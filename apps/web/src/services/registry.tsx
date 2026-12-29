import { lazy, type ComponentType } from 'react'

/** The first page of every service that has pages of its own. Loaded when somebody opens it. */
export const services: Readonly<Record<string, ComponentType>> = {
  proxmox: lazy(async () => ({
    default: (await import('./proxmox/MachinesPage')).MachinesPage,
  })),
}
