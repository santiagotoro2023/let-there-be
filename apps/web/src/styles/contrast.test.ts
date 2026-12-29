import { readFileSync } from 'node:fs'
import {
  blend,
  converter,
  formatHex,
  formatHex8,
  interpolate,
  parse,
  wcagContrast,
  type Rgb,
} from 'culori'
import { describe, expect, it } from 'vitest'
import { accents, cardStrength, customAccent, hoverOf, readable, type Accent } from '../art/accent'
import { artworkStrength, brightestBehindRail, rampOf } from '../art/ramp'

const rgb = converter('rgb')
const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')

/** The first value of a token, so the test measures the real file and not a copy of it. */
function token(name: string, cards?: string): Rgb {
  const own = cards && new RegExp(`data-cards='${cards}'\\] {([^}]+)}`).exec(css)?.[1]
  const value = new RegExp(`--${name}: ([^;]+);`).exec(own?.includes(`--${name}:`) ? own : css)?.[1]
  const color = value === undefined ? undefined : rgb(parse(value))
  if (!color) throw new Error(`No colour in --${name}`)
  return color
}

const over = (top: Rgb | string, below: string): string =>
  formatHex(blend([below, top], 'normal', 'rgb'))
const faded = (color: string, alpha: number): Rgb => {
  const value = rgb(color)
  if (!value) throw new Error(`Not a colour: ${color}`)
  return { ...value, alpha }
}

function pairs(accent: Accent, picture: 'black' | 'white', cards?: string) {
  const ground = formatHex(token('ground'))
  const ramp = rampOf(accent.fill)
  const shown = (brightness: number) =>
    formatHex(interpolate([ground, ramp(brightness)], 'rgb')(artworkStrength))
  const brightness = picture === 'white' ? 1 : 0

  const art = shown(brightness)
  const behindRail = shown(Math.min(brightness, brightestBehindRail(accent.fill, ground)))
  const stage = over(token('stage'), art)
  const card = over(token('card', cards), stage)
  const panel = formatHex(token('panel'))
  const surfaces: Record<string, string> = {
    stage,
    card,
    panel,
    composer: over(token('composer'), stage),
    elevated: formatHex(token('elevated')),
    floating: formatHex(token('floating')),
    'row under the pointer': over(token('fill-hover'), card),
    'selected row': over(token('fill-selected'), panel),
    field: over(token('fill-field'), card),
    button: over(token('fill-control-hover'), card),
    notice: over(faded(accent.fill, 0.1), stage),
  }
  const list: [string, string, string][] = []
  for (const [name, surface] of Object.entries(surfaces)) {
    for (const ink of ['ink', 'ink-2', 'ink-3', 'ink-4'])
      list.push([`${ink} on ${name}`, over(token(ink), surface), surface])
    for (const status of ['ok', 'warn', 'bad'])
      list.push([`${status} on ${name}`, formatHex(token(status)), surface])
    list.push([`accent-ink on ${name}`, accent.ink, surface])
  }
  for (const [name, surface] of [
    ['rail', behindRail],
    ['rail, active', over(token('fill-selected'), behindRail)],
    ['chip', over(token('chip'), behindRail)],
  ] as const)
    list.push([`ink on ${name}`, formatHex(token('ink')), surface])
  list.push(['ink-4 on rail', over(token('ink-4'), behindRail), behindRail])
  list.push(['on-accent on accent', accent.onFill, accent.fill])
  list.push(['on-accent on accent-hover', accent.onFill, hoverOf(accent.fill)])
  list.push(['on-danger on danger', formatHex(token('on-danger')), formatHex(token('danger'))])
  const segment = over(faded(accent.fill, 0.25), surfaces.field ?? card)
  list.push(['ink on active segment', formatHex(token('ink')), segment])
  const strongest = cardStrength(accent.fill) / 100
  for (const strength of [strongest, strongest * 0.44]) {
    const selected = over(faded(accent.fill, strength), panel)
    list.push([`ink on panel card ${String(strength)}`, formatHex(token('ink')), selected])
    list.push([`ink-2 on panel card ${String(strength)}`, over(token('ink-2'), selected), selected])
  }
  return list
}

const tooLow = (accent: Accent, cards?: string) =>
  (['black', 'white'] as const).flatMap((picture) =>
    pairs(accent, picture, cards)
      .map(([name, text, surface]) => ({ name, picture, contrast: wcagContrast(text, surface) }))
      .filter(({ contrast }) => contrast < readable)
      .map(({ name, contrast }) => `${name}, ${picture} picture: ${contrast.toFixed(2)}`),
  )

describe('contrast', () => {
  it.each(Object.entries(accents))('every text is readable with accent %s', (_, accent) => {
    expect(tooLow(accent)).toEqual([])
  })

  it.each(['faint', 'strong'])('every text is readable on cards that are %s', (cards) => {
    expect(formatHex8(token('card', cards))).not.toBe(formatHex8(token('card')))
    for (const accent of Object.values(accents)) expect(tooLow(accent, cards)).toEqual([])
  })

  // A fixed sequence, so that a failure can be repeated.
  const picked = Array.from(
    { length: 50 },
    (_, i) => `#${((i * 0x9e3779b1 + 0x51ed27) & 0xffffff).toString(16).padStart(6, '0')}`,
  )
  it.each(picked)('every text is readable with custom accent %s', (color) => {
    expect(tooLow(customAccent(color))).toEqual([])
  })

  it('body text on the stage reaches 6:1 over a white picture', () => {
    const list = pairs(accents.violet, 'white').filter(([name]) => name === 'ink-2 on stage')
    expect(list).toHaveLength(1)
    for (const [, text, surface] of list)
      expect(wcagContrast(text, surface)).toBeGreaterThanOrEqual(6)
  })

  it('tokens.css starts with the violet accent', () => {
    expect(formatHex(token('accent'))).toBe(accents.violet.fill)
    expect(formatHex(token('on-accent'))).toBe(accents.violet.onFill)
    expect(formatHex(token('accent-ink'))).toBe(accents.violet.ink)
  })
})

describe('customAccent', () => {
  it('fills the selected card as Hermes does with violet, and less with a bright accent', () => {
    expect(cardStrength(accents.violet.fill)).toBe(45)
    expect(cardStrength(accents.yellow.fill)).toBeLessThan(45)
  })
  it('keeps a colour that already works', () => {
    expect(customAccent('#6d28d9')).toMatchObject({ fill: '#6d28d9', corrected: false })
  })
  it('says when it had to change the colour', () => {
    expect(customAccent('#777777').corrected).toBe(true)
  })
  it('handles black and white', () => {
    expect(customAccent('#000000').fill).toBe('#000000')
    expect(customAccent('#ffffff').fill).toBe('#ffffff')
  })
})
