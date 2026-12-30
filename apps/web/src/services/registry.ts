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
  nginx: laterOn(async () => (await import('./nginx/NginxPages')).NginxPages),
  ollama: laterOn(async () => (await import('./ollama/OllamaPages')).OllamaPages),
  proxmox: laterOn(async () => (await import('./proxmox/ProxmoxPages')).ProxmoxPages),
  wireguard: laterOn(async () => (await import('./wireguard/WireguardPages')).WireguardPages),
}

/** The one thing about an app that is worth a line on Home. */
export const headlines: Readonly<Partial<Record<string, ComponentType<{ app: App }>>>> = {
  nginx: laterOn(async () => (await import('./nginx/Headline')).Headline),
  ollama: laterOn(async () => (await import('./ollama/Headline')).Headline),
  proxmox: laterOn(async () => (await import('./proxmox/Headline')).Headline),
  wireguard: laterOn(async () => (await import('./wireguard/Headline')).Headline),
}

/** What the settings of such an app have besides those that every app has. Each is a tab. */
export const settingsTabs: Readonly<
  Partial<
    Record<
      string,
      readonly { id: 'server' | 'cloud' | 'protection'; Tab: ComponentType<{ app: App }> }[]
    >
  >
> = {
  ollama: [
    { id: 'server', Tab: laterOn(async () => (await import('./ollama/ServerTab')).ServerTab) },
    { id: 'cloud', Tab: laterOn(async () => (await import('./ollama/CloudTab')).CloudTab) },
  ],
  proxmox: [
    {
      id: 'protection',
      Tab: laterOn(async () => (await import('./proxmox/ProtectionTab')).ProtectionTab),
    },
  ],
}
