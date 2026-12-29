import { contrast, mix } from './colour.ts'

/** How strongly the picture shows over --ground at most: --artwork (DESIGN.md section 9). */
export const artworkStrength = 0.8

/**
 * Maps a grey picture's brightness (0 to 1) to colour: from a very dark tone of the accent over the
 * accent itself to near white. The dark end is not black, as measured in reference/01.
 * That is why one set of pictures fits every accent.
 */
export function rampOf(accent: string): (brightness: number) => string {
  const stops: [at: number, colour: string][] = [
    [0, mix('#000000', accent, 0.14)],
    [0.2, mix('#000000', accent, 0.2)],
    [0.45, mix('#000000', accent, 0.5)],
    [0.7, accent],
    [1, '#f8f8ff'],
  ]
  return (brightness) => {
    const next = Math.max(
      1,
      stops.findIndex(([at]) => at >= brightness),
    )
    const [from, below] = stops[next - 1] ?? [0, accent]
    const [to, above] = stops[next] ?? [1, accent]
    return mix(below, above, (brightness - from) / (to - from))
  }
}

/**
 * The rail and the status bar lie on the picture without a veil. A picture that is bright there,
 * for example an upload, is held back to the brightness at which their icons can still be read.
 */
export function brightestBehindRail(accent: string, ground: string): number {
  const ramp = rampOf(accent)
  const shown = (brightness: number): string => mix(ground, ramp(brightness), artworkStrength)
  const icon = (background: string): string => mix(background, '#f2f2f2', 0.6)
  const steps = 200
  let limit = 0
  for (let i = 0; i <= steps; i += 1) {
    const background = shown(i / steps)
    // Slightly above 4.5, because the canvas rounds each channel.
    if (contrast(icon(background), background) < 4.6) break
    limit = i / steps
  }
  return limit
}
