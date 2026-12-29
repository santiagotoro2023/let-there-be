import { expect, it } from 'vitest'
import { csvOf } from './csv'

it('keeps commas, quotes and line breaks inside their field', () => {
  expect(csvOf([['a, b', 'say "hi"'], ['two\nlines']])).toBe('"a, b","say ""hi"""\r\n"two\nlines"')
})

it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1'])('does not let Excel run %j', (field) => {
  expect(csvOf([[field]])).toBe(`"'${field}"`)
})
