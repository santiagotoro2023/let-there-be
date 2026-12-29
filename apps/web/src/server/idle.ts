/** After so long without a key or a pointer, nobody is there. */
const after = 60_000
let last = Date.now()

/** From now on it is noticed when somebody touches the page. */
export function watchHands(): void {
  const touched = () => {
    last = Date.now()
  }
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) {
    window.addEventListener(type, touched, { capture: true, passive: true })
  }
}

/** Whether the page asks by itself. Such questions do not keep somebody signed in. */
export const isIdle = (): boolean => Date.now() - last > after
