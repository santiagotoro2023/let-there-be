import { createStore } from '../store'

/** Which step is shown. Undefined: no tour. */
const place = createStore<number | undefined>(undefined)
export const useTour = place.use
export const showStep = (next: number): void => {
  place.set(next)
}
export const startTour = (): void => {
  place.set(0)
}
export const endTour = (): void => {
  place.set(undefined)
}
