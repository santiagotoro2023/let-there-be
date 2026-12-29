import './colorModes'
import { converter, formatHex, interpolate, wcagContrast } from 'culori/fn'

const toRgb = converter('rgb')

/** How strongly the picture shows over --ground at most: --artwork (DESIGN.md section 9). */
export const artworkStrength = 0.8

/**
 * Maps a grey picture's brightness (0 to 1) to colour: from a very dark tone of the accent over the
 * accent itself to near white. The dark end is not black, as measured in reference/01.
 * That is why one set of pictures fits every accent.
 */
export function rampOf(accent: string): (brightness: number) => string {
  const toned = (strength: number): string =>
    formatHex(interpolate(['#000000', accent], 'rgb')(strength))
  const colour = interpolate(
    [
      [toned(0.14), 0],
      [toned(0.2), 0.2],
      [toned(0.5), 0.45],
      [accent, 0.7],
      ['#f8f8ff', 1],
    ],
    'rgb',
  )
  return (brightness) => formatHex(colour(brightness))
}

/**
 * The rail and the status bar lie on the picture without a veil. A picture that is bright there,
 * for example an upload, is held back to the brightness at which their icons can still be read.
 */
export function brightestBehindRail(accent: string, ground: string): number {
  const ramp = rampOf(accent)
  const shown = (brightness: number): string =>
    formatHex(interpolate([ground, ramp(brightness)], 'rgb')(artworkStrength))
  const icon = (background: string): string =>
    formatHex(interpolate([background, '#f2f2f2'], 'rgb')(0.6))
  const steps = 200
  let limit = 0
  for (let i = 0; i <= steps; i += 1) {
    const background = shown(i / steps)
    // Slightly above 4.5, because the canvas rounds each channel.
    if (wcagContrast(icon(background), background) < 4.6) break
    limit = i / steps
  }
  return limit
}

export const rgbBytes = (hex: string): [number, number, number] => {
  const { r, g, b } = toRgb(hex) ?? { r: 0, g: 0, b: 0 }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
}
