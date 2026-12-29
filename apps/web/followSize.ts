const pixels = /(?<![\w#.-])(-?)(\d*\.?\d+)px\b/g

/**
 * Sizes are written in pixels, as in DESIGN.md, and grow with the size that a person chooses: every
 * length becomes a share of the root's font size. Lines of one pixel stay what they are, and so do
 * media queries, which know nothing of the page.
 */
export const inRem = (value: string): string =>
  value.replace(pixels, (all: string, sign: string, number: string) =>
    Number(number) <= 1 ? all : `${sign}${String(Number(number) / 16)}rem`,
  )

export const followSize = {
  postcssPlugin: 'follow-size',
  Declaration(declaration: { value: string }) {
    if (declaration.value.includes('url(')) return
    const next = inRem(declaration.value)
    if (next !== declaration.value) declaration.value = next
  },
}
