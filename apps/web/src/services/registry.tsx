import { lazy, type ComponentType } from 'react'

/** The first page of every service that has pages of its own. Loaded when somebody opens it. */
export const services: Readonly<Record<string, ComponentType>> = {
  nginx: lazy(async () => ({ default: (await import('./nginx/SitesPage')).SitesPage })),
  paperless: lazy(async () => ({
    default: (await import('./paperless/DocumentsPage')).DocumentsPage,
  })),
  ollama: lazy(async () => ({ default: (await import('./chat/ChatPage')).ChatPage })),
  proxmox: lazy(async () => ({
    default: (await import('./proxmox/MachinesPage')).MachinesPage,
  })),
}
