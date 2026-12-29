/* The few sums with colours that the first page needs. culori does them too and checks these in
   colour.test.ts, but its spaces and parsers would be 7 KB of the first download. */

type Three = [number, number, number]

/** Red, green and blue from 0 to 255. Every colour here is written as `#rrggbb`. */
export function rgbBytes(hex: string): Three {
  if (!/^#[\da-f]{6}$/i.test(hex)) throw new Error(`Not a colour: ${hex}`)
  const all = Number.parseInt(hex.slice(1), 16)
  return [all >> 16, (all >> 8) & 255, all & 255]
}

const toHex = (channels: Three): string =>
  `#${channels
    .map((value) =>
      Math.round(Math.min(255, Math.max(0, value)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`

/** `share` of the second colour over the first, as `color-mix` in sRGB does it. */
export function mix(below: string, above: string, share: number): string {
  const [r, g, b] = rgbBytes(below)
  const [toR, toG, toB] = rgbBytes(above)
  return toHex([r + (toR - r) * share, g + (toG - g) * share, b + (toB - b) * share])
}

const linear = (byte: number): number => {
  const value = byte / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}
const encoded = (value: number): number =>
  value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055

const luminance = (hex: string): number => {
  const [r, g, b] = rgbBytes(hex)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** From 1 to 21, as WCAG counts it. */
export function contrast(one: string, other: string): number {
  const [a, b] = [luminance(one), luminance(other)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** Lightness from 0 to 1, and how far the colour lies from grey on two axes: OKLab. */
export function oklab(hex: string): Three {
  const [r, g, b] = rgbBytes(hex).map(linear) as Three
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function fromOklab([lightness, a, b]: Three): Three {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    encoded(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    encoded(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    encoded(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

const exists = (channels: Three): boolean =>
  channels.every((value) => value >= -0.0001 && value <= 1.0001)

/** The same hue, lighter or darker. Loses as much colour as a screen cannot show at that lightness. */
export function withLightness(hex: string, lightness: number): string {
  const [, a, b] = oklab(hex)
  const at = (colour: number): Three => fromOklab([lightness, a * colour, b * colour])
  let [none, full] = [0, 1]
  if (exists(at(1))) none = 1
  else {
    while (full - none > 0.0005) {
      const half = (none + full) / 2
      if (exists(at(half))) none = half
      else full = half
    }
  }
  return toHex(at(none).map((value) => value * 255) as Three)
}
