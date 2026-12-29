/** Sizes in code are written as in DESIGN.md too. This makes them follow the chosen size. A share such as `100%` stays. */
export const rem = (size: number | string): string =>
  typeof size === 'number' ? `${String(size / 16)}rem` : size

/** For what counts in real pixels: canvases, pointers, places in the window. */
export const scaleNow = (): number =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16
