import { clampChroma, converter, formatHex, interpolate, wcagContrast } from 'culori'
import { describe, expect, it } from 'vitest'
import { contrast, mix, oklab, rgbBytes, withLightness } from './colour'

// Every corner of the cube, its middles, and a fixed sequence through the rest.
const edge = ['00', '01', '80', 'ff']
const colours = [
  ...edge.flatMap((r) => edge.flatMap((g) => edge.map((b) => `#${r}${g}${b}`))),
  ...Array.from(
    { length: 200 },
    (_, i) => `#${((i * 0x9e3779b1 + 0x51ed27) & 0xffffff).toString(16).padStart(6, '0')}`,
  ),
]
const pairs = colours.map(
  (one, at) => [one, colours[(at * 7 + 3) % colours.length] ?? one] as const,
)
const oklch = converter('oklch')

/** The largest difference in one channel, of 255. */
const apart = (one: string, other: string): number =>
  Math.max(...rgbBytes(one).map((value, at) => Math.abs(value - (rgbBytes(other)[at] ?? 0))))

describe('colours, compared with culori', () => {
  it('mixes the same', () => {
    for (const [one, other] of pairs)
      for (const share of [0, 0.12, 0.45, 0.8, 1])
        expect(
          apart(mix(one, other, share), formatHex(interpolate([one, other], 'rgb')(share))),
        ).toBeLessThanOrEqual(1)
  })

  it('counts the same contrast', () => {
    for (const [one, other] of pairs)
      expect(contrast(one, other)).toBeCloseTo(wcagContrast(one, other), 2)
  })

  it('sees the same lightness', () => {
    for (const one of colours) expect(oklab(one)[0]).toBeCloseTo(oklch(one)?.l ?? NaN, 4)
  })

  it('makes a colour lighter and darker in the same way', () => {
    for (const one of colours)
      for (const l of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
        const same = oklch(one)
        if (!same) throw new Error(one)
        const wanted = formatHex(clampChroma({ ...same, l }, 'oklch'))
        expect([one, l, apart(withLightness(one, l), wanted) <= 2]).toEqual([one, l, true])
      }
  })

  it('refuses what is not a colour', () => {
    expect(() => rgbBytes('red')).toThrow('Not a colour: red')
  })
})
