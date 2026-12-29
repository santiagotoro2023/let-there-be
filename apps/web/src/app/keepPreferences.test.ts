import type { OwnPreferencesChange, PreferencesView } from '@let-there-be/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const view = (more: Partial<PreferencesView> = {}): PreferencesView => ({
  ...{ own: {}, everyone: {}, locked: [], undoable: false },
  ...more,
})
const person = (more: Partial<PreferencesView> = {}, id = 'anna') => ({
  ...{ id, language: 'en' as const, viewingAs: false, preferences: view(more) },
})

/** The server, whose answers wait until the test lets them go. */
let saved: OwnPreferencesChange[]
let answers: { done: () => void; refuse: () => void }[]
let failed: number
let app: typeof import('./preferences')
beforeEach(async () => {
  vi.resetModules()
  app = await import('./preferences')
  ;[saved, answers, failed] = [[], [], 0]
  app.connectPreferences({
    save: (change) => {
      saved.push(change)
      return new Promise<void>((done, reject) => {
        answers.push({
          done,
          refuse: () => {
            reject(new Error('refused'))
          },
        })
      })
    },
    failed: () => {
      failed += 1
    },
  })
})
const settle = () => new Promise((done) => setTimeout(done))
const now = () => app.getPreferences()

describe('settings of the person who is signed in', () => {
  it('own choices lie on top of what everybody begins with', () => {
    app.takePerson(person({ own: { accent: 'cyan' }, everyone: { accent: 'red', wide: true } }))
    expect(now()).toMatchObject({ accent: 'cyan', wide: true, grain: true })
  })

  it('what an admin has fixed wins, and is not sent', () => {
    app.takePerson(
      person({ own: { accent: 'cyan' }, everyone: { accent: 'red' }, locked: ['accent'] }),
    )
    expect(now().accent).toBe('red')
    app.setPreferences({ accent: 'green' })
    expect(now().accent).toBe('red')
    expect(saved).toEqual([])
  })

  it('shows a change at once and sends one after the other, the last one of each', async () => {
    app.takePerson(person())
    app.setPreferences({ accent: 'cyan' })
    app.setPreferences({ accent: 'green' })
    app.setPreferences({ accent: 'red', wide: true })
    expect(now()).toMatchObject({ accent: 'red', wide: true })
    expect(saved).toEqual([{ accent: 'cyan' }])
    answers[0]?.done()
    await settle()
    expect(saved).toEqual([{ accent: 'cyan' }, { accent: 'red', wide: true }])
    expect(now().accent).toBe('red')
  })

  it('goes back to how it was if the server refuses', async () => {
    app.takePerson(person({ own: { accent: 'cyan' } }))
    app.setPreferences({ accent: 'green' })
    answers[0]?.refuse()
    await settle()
    expect(now().accent).toBe('cyan')
    expect(failed).toBe(1)
  })

  it('choosing the default again is not a choice of its own', () => {
    app.takePerson(person({ own: { accent: 'cyan' }, everyone: { accent: 'red' } }))
    app.setPreferences({ accent: 'red' })
    expect(saved).toEqual([{ accent: null }])
  })

  it('the width of the list panel stays on this device', () => {
    app.takePerson(person())
    app.setPreferences({ panelWidth: 300 })
    expect(now().panelWidth).toBe(300)
    expect(saved).toEqual([])
  })

  it('never saves what one person chose for the next one', async () => {
    app.takePerson(person())
    app.setPreferences({ accent: 'cyan' })
    app.setPreferences({ accent: 'green' })
    app.takePerson(person({}, 'marco'))
    answers[0]?.done()
    await settle()
    expect(saved).toEqual([{ accent: 'cyan' }])
    expect(now().accent).toBe('violet')
  })
})
