import { useEffect } from 'react'
import { createStore } from '../store'

/** What the page calls itself. The helper says which one it sees. */
const name = createStore('')
export const useStageName = name.use

export function useNamedStage(title: string): void {
  useEffect(() => {
    name.set(title)
  }, [title])
}
