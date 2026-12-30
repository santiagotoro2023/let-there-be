import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { deLater } from '../../i18n/deLater'
import { enLater } from '../../i18n/enLater'
import { serverSettings } from './serverSettings'

const folder = new URL('../../../../../docs/coverage/', import.meta.url)
const read = (file: string) => readFileSync(new URL(file, folder), 'utf8')

it('shows every setting that the server of Ollama reads, in words', () => {
  const { environment } = JSON.parse(read('ollama.json')) as { environment: string[] }
  const list = read('ollama.md')
  const useful = environment.filter(
    (name) => !new RegExp(`^\\| \`${name}\`.*\\| impossible \\|$`, 'm').test(list),
  )
  const shown = Object.values(serverSettings).flatMap((group) => group.map(({ name }) => name))
  expect(shown.toSorted()).toEqual(useful.toSorted())
  for (const { ollamaServer } of [enLater, deLater]) {
    expect(Object.keys(ollamaServer.settings).toSorted()).toEqual(useful.toSorted())
  }
})
