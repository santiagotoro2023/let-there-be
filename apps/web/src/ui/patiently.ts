/**
 * Loads a part of the app, and tries again if it does not arrive. While a phone changes networks or a VPN
 * connects, the browser gives up everything that is on its way, and that alone would take a page down.
 */
export async function patiently<Part>(load: () => Promise<Part>): Promise<Part> {
  for (const pause of [300, 1500, 4000]) {
    try {
      return await load()
    } catch {
      await new Promise((resolve) => setTimeout(resolve, pause))
      await stylesAgain()
    }
  }
  return load()
}

const lost = new Set<HTMLLinkElement>()
// The tests of what lies behind the pages have no window.
if (typeof window !== 'undefined') {
  window.addEventListener(
    'error',
    ({ target }) => {
      if (target instanceof HTMLLinkElement && target.rel === 'stylesheet') lost.add(target)
    },
    // It does not rise from the element, so it is only heard on the way down.
    true,
  )
}

/** What Vite puts in to load a part asks for each stylesheet once, also if it never came. */
async function stylesAgain(): Promise<void> {
  const all = [...lost]
  lost.clear()
  await Promise.all(
    all.map(
      (link) =>
        new Promise((resolve) => {
          const next = link.cloneNode() as HTMLLinkElement
          next.addEventListener('load', resolve)
          // Then it is lost once more, and its turn comes again.
          next.addEventListener('error', resolve)
          link.replaceWith(next)
        }),
    ),
  )
}
