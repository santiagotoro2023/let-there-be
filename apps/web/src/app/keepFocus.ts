const pressable =
  'a[href], button:not(:disabled), input:not(:disabled), select, textarea, [tabindex="0"]'

const canTakeIt = (one: HTMLElement) =>
  one.tabIndex >= 0 && one.checkVisibility({ visibilityProperty: true }) && !one.closest('[inert]')

/** The first thing in it that can have the focus, or it itself. */
function stopIn(part: Element | undefined): HTMLElement | undefined {
  if (!part) return undefined
  // From outside the page, only to its beginning: the first button may be one that does something.
  if (part instanceof HTMLElement && part.matches('main')) return part
  return [part, ...part.querySelectorAll(pressable)]
    .filter((one) => one instanceof HTMLElement && one.matches(pressable))
    .find((one): one is HTMLElement => canTakeIt(one as HTMLElement))
}

/**
 * What somebody presses is often gone afterwards: a deleted row, a removed widget, "Customise". The
 * browser then has the focus nowhere, and a screen reader begins again at the top. This gives it to
 * what has taken the place, or to the nearest thing around it.
 */
export function keepFocus(root: HTMLElement): void {
  /** Where the focus was last, from the inside out, and at which place in what is around it. */
  let last:
    { element: Element; path: string; around: { parent: Element; place: number }[] } | undefined
  let timer: number | undefined

  root.addEventListener('focusin', ({ target }) => {
    if (!(target instanceof Element)) return
    const around = []
    for (let one = target; one !== root && one.parentElement; one = one.parentElement) {
      const parent = one.parentElement
      around.push({ parent, place: [...parent.children].indexOf(one) })
    }
    last = { element: target, path: window.location.pathname, around }
  })

  const settle = () => {
    timer = undefined
    if (!last || last.element.isConnected) return
    // Dialogs and menus stand outside of the page and give the focus back themselves. A toast calls
    // itself a dialog too, but never takes the focus.
    const isOver = document.querySelector(
      ':is([role=dialog], [role=alertdialog]):not([aria-modal=false]), [role=menu]',
    )
    const isLost = document.activeElement === document.body
    if (isOver) {
      timer = window.setTimeout(settle, 50)
      return
    }
    const { around, path } = last
    last = undefined
    if (!isLost) return
    if (path !== window.location.pathname) {
      // Another page: it begins with its title, not with whatever stands at the same place.
      root.querySelector<HTMLElement>('main')?.focus({ preventScroll: true })
      return
    }
    for (const { parent, place } of around) {
      if (!parent.isConnected) continue
      const { children } = parent
      const next = stopIn(children[place]) ?? stopIn(children[place - 1]) ?? stopIn(parent)
      if (next) {
        next.focus({ preventScroll: true })
        return
      }
    }
  }
  new MutationObserver(() => {
    if (!last || last.element.isConnected) return
    // First whoever knows better, such as a menu that closes.
    timer ??= window.setTimeout(settle, 50)
  }).observe(root, { subtree: true, childList: true })
}
