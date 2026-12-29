import { expect, it } from 'vitest'
import { catalogue } from '../sample/catalogue'
import { logoOf } from './appLogos'

it('every app has a logo in our pixels', () => {
  expect(catalogue.filter(({ id }) => !logoOf(id)).map(({ name }) => name)).toEqual([])
})
