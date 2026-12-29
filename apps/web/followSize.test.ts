import { expect, it } from 'vitest'
import { inRem } from './followSize'

it.each([
  ['36px', '2.25rem'],
  ['0 8px 24px rgb(0 0 0 / 0.5)', '0 0.5rem 1.5rem rgb(0 0 0 / 0.5)'],
  ['calc(100vw - 2 * var(--space-6) - 8px)', 'calc(100vw - 2 * var(--space-6) - 0.5rem)'],
  ['-50% calc(-50% + 8px)', '-50% calc(-50% + 0.5rem)'],
  ['-8px', '-0.5rem'],
  ['1px solid var(--line)', '1px solid var(--line)'],
  ['-1px', '-1px'],
  ['var(--size-12px)', 'var(--size-12px)'],
])('turns %s into %s', (written, built) => {
  expect(inRem(written)).toBe(built)
})
