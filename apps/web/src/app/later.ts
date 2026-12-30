import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import { restOfTexts } from '../i18n'
import { patiently } from '../ui/patiently'

const waiting: (() => Promise<unknown>)[] = []

/** Has a file fetched once the first page stands, so that nobody waits for it later. */
export function soon<Load extends () => Promise<unknown>>(load: Load): Load {
  waiting.push(load)
  return load
}

/** A part comes with the texts that the first page does not have. */
export const withTexts =
  <Part>(load: () => Promise<Part>): (() => Promise<Part>) =>
  async () => {
    const [part] = await Promise.all([patiently(load), restOfTexts()])
    return part
  }

/**
 * A part that is not needed for the first picture. Not for what has to answer a key at once: React
 * waits a third of a second before it shows something that came late.
 */
export const laterOn = <Props>(
  load: () => Promise<ComponentType<Props>>,
): LazyExoticComponent<ComponentType<Props>> =>
  lazy(soon(withTexts(async () => ({ default: await load() }))))

/** One by one, in the order in which they were asked for. */
export function loadTheRest(): void {
  const next = () => {
    const load = waiting.shift()
    // Without a network the part itself says so when somebody opens it.
    if (load) void load().then(later, later)
  }
  const later = () => {
    window.setTimeout(next, 50)
  }
  // The first page asks the server for its things first. scripts/speed.mjs counts until then.
  window.setTimeout(next, 1000)
}
