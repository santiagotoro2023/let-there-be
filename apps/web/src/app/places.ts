import { createStore } from './store'

const places = createStore<readonly string[]>([])
/** The last pages somebody was on, newest first. */
export const useLastPlaces = places.use

export const rememberPlace = (path: string): void => {
  places.set((all) => [path, ...all.filter((other) => other !== path)].slice(0, 12))
}
