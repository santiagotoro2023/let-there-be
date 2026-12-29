import { createContext, use } from 'react'

/** The server has gone away: what changes something waits until it is back (docs/SCREENS.md 10). */
export const OfflineContext = createContext(false)
export const useOffline = () => use(OfflineContext)
