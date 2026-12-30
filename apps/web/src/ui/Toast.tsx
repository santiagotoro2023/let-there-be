import { useEffect, useState, type ComponentType } from 'react'
import { patiently } from './patiently'

interface Told {
  description?: string
  /** Only where it really undoes. */
  undo?: () => void
}
interface Entry {
  title: string
  description?: string | undefined
  type: 'done' | 'error'
  /** Milliseconds. 0: stays. */
  timeout: number
  actionProps?: { onClick: () => void }
}
type Add = (entry: Entry) => unknown

let add: Add | undefined
let show: (() => Promise<void>) | undefined
const waiting: Entry[] = []

function tell(entry: Entry): void {
  if (add) add(entry)
  else {
    waiting.push(entry)
    // Without the server the frame says so itself, and the toast comes once it is back.
    startToasts().catch(() => undefined)
  }
}

export const toast = {
  /** Repeats the verb of the button: "VM stopped". Leaves after 5 seconds. */
  done: (title: string, { description, undo }: Told = {}): void => {
    tell({
      title,
      description,
      type: 'done',
      timeout: 5000,
      ...(undo && { actionProps: { onClick: undo } }),
    })
  },
  /**
   * What happened and what to do now. Stays until it is closed. Without a higher priority, because the
   * list would then hide it from screen readers after reading it out once.
   */
  failed: (title: string, description: string): void => {
    tell({ title, description, type: 'error', timeout: 0 })
  },
}

/** For the list alone: what was told before it was there, and everything from now on. */
export function takeToasts(next: Add): () => void {
  add = next
  waiting.splice(0).forEach(next)
  return () => {
    add = undefined
  }
}

/**
 * Fetches the list. The first page does not need it, but it has to be there before the first toast:
 * screen readers only read what changes in a region they already know.
 */
export const startToasts = async (): Promise<void> => show?.()

/** Goes once into the app. */
export function Toasts() {
  const [List, setList] = useState<ComponentType>()
  useEffect(() => {
    show = async () => {
      const { ToastList } = await patiently(() => import('./ToastList'))
      setList(() => ToastList)
    }
    if (waiting.length > 0) startToasts().catch(() => undefined)
    return () => {
      show = undefined
    }
  }, [])
  return List ? <List /> : null
}
