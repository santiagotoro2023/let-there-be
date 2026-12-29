import {
  blend,
  clampChroma,
  converter,
  formatHex,
  interpolate,
  parse,
  wcagContrast,
  type Color,
} from 'culori/fn'
import { oklch } from './colorModes'

/** Text on a surface needs at least this contrast (DESIGN.md section 12). */
export const readable = 4.5

const lightText = '#f2f2f2'
const darkText = '#0b0b24'
/** The lightest surface a link can stand on: a hovered control on a card, over a white picture. */
const lightestSurface = '#2e2e3f'
const panel = '#151420'

export interface Accent {
  /** --accent */
  fill: string
  /** --on-accent */
  onFill: string
  /** --accent-ink */
  ink: string
}

export const accents = {
  blue: { fill: '#0000f2', onFill: lightText, ink: '#8b8bff' },
  violet: { fill: '#6d28d9', onFill: lightText, ink: '#b79cff' },
  pink: { fill: '#b0124f', onFill: lightText, ink: '#ff80b0' },
  red: { fill: '#c40d0d', onFill: lightText, ink: '#ff8080' },
  orange: { fill: '#a33f00', onFill: lightText, ink: '#ff9a52' },
  yellow: { fill: '#f2f200', onFill: darkText, ink: '#f2f200' },
  green: { fill: '#00f279', onFill: darkText, ink: '#3fd68a' },
  cyan: { fill: '#00f2f2', onFill: darkText, ink: '#00f2f2' },
} as const satisfies Record<string, Accent>

export type AccentName = keyof typeof accents

/** The same mix as --accent-hover in tokens.css. */
export const hoverOf = (fill: string): string =>
  formatHex(interpolate([fill, lightText], 'rgb')(0.12))

const toRgb = converter('rgb')

/**
 * How strongly the selected card in the list panel is filled, in percent. Violet takes 45 as in
 * Hermes. A bright accent takes less, or the second line on the card could not be read.
 */
export function cardStrength(fill: string): number {
  const color = toRgb(fill)
  if (!color) throw new Error(`Not a colour: ${fill}`)
  let strength = 45
  for (; strength > 0; strength -= 1) {
    const card = formatHex(blend([panel, { ...color, alpha: strength / 100 }], 'normal', 'rgb'))
    const text = formatHex(interpolate([card, lightText], 'rgb')(0.7))
    if (wcagContrast(text, card) >= readable) break
  }
  return strength
}

const withLightness = (color: Color, lightness: number): string =>
  formatHex(clampChroma({ ...oklch(color), l: lightness }, 'oklch'))

const fits = (fill: string, onFill: string): boolean =>
  wcagContrast(onFill, fill) >= readable && wcagContrast(onFill, hoverOf(fill)) >= readable

const step = 0.005

/**
 * Turns any colour a person picks into an accent that stays readable. Some middle tones carry
 * neither light nor dark text well enough. Those move to the nearest lightness that works, and
 * `corrected` tells the page to say so.
 */
export function customAccent(picked: string): Accent & { corrected: boolean } {
  const color = parse(picked)
  if (!color) throw new Error(`Not a colour: ${picked}`)
  const start = oklch(color).l

  let fill = formatHex(color)
  let onFill = [lightText, darkText].find((text) => fits(fill, text))
  const corrected = onFill === undefined
  for (let distance = step; onFill === undefined; distance += step) {
    const darker = withLightness(color, Math.max(0, start - distance))
    const lighter = withLightness(color, Math.min(1, start + distance))
    if (fits(darker, lightText)) [fill, onFill] = [darker, lightText]
    else if (fits(lighter, darkText)) [fill, onFill] = [lighter, darkText]
  }

  let ink = fill
  for (let l = oklch(fill)?.l ?? start; wcagContrast(ink, lightestSurface) < readable;) {
    l = Math.min(1, l + step)
    ink = withLightness(color, l)
  }
  return { fill, onFill, ink, corrected }
}
