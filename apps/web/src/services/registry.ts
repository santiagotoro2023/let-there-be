import type { App } from '@let-there-be/shared'
import type { ComponentType } from 'react'
import { laterOn } from '../app/later'

export interface ServiceProps {
  app: App
  /** What stands behind `/a/<app>/`. Empty at the start. */
  path: string
}

/** The apps with pages of their own here, by their connector. One line for each. */
export const services: Readonly<Partial<Record<string, ComponentType<ServiceProps>>>> = {
  ollama: laterOn(async () => (await import('./ollama/OllamaPages')).OllamaPages),
}
