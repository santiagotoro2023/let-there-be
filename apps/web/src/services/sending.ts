import type { App } from '@let-there-be/shared'
import { createStore } from '../app/store'
import { sendFile } from '../server/api'
import { askAgain } from '../server/queries'

/** A file on its way from this browser to a service. It goes on while somebody looks at other pages. */
export interface Sending {
  id: string
  app: string
  name: string
  done: number
  total: number
  stop: () => void
}

let count = 0
const state = createStore<readonly Sending[]>([])
export const useSendings = (app: App): readonly Sending[] =>
  state.use().filter((one) => one.app === app.id)

/** Only this page has the file. Whoever closes it is asked first. */
const stay = (event: BeforeUnloadEvent) => {
  event.preventDefault()
}

/** Gives back the task with which the service goes on once it has the file. */
export async function sendTo(
  app: App,
  action: string,
  file: File,
  query: Record<string, string>,
): Promise<string> {
  count += 1
  const id = String(count)
  const gone = new AbortController()
  const { name = file.name } = query
  const own = { id, app: app.id, name, done: 0, total: file.size }
  if (state.get().length === 0) window.addEventListener('beforeunload', stay)
  state.set((all) => [
    ...all,
    {
      ...own,
      stop: () => {
        gone.abort()
      },
    },
  ])
  try {
    const path = `/apps/${app.id}/files/${action}?${new URLSearchParams(query).toString()}`
    const { task } = await sendFile<{ task: string }>(path, file, {
      signal: gone.signal,
      onProgress: (done) => {
        const most = Math.min(done, file.size)
        state.set((all) => all.map((one) => (one.id === id ? { ...one, done: most } : one)))
      },
    })
    await askAgain('/tasks')
    return task
  } finally {
    state.set((all) => all.filter((one) => one.id !== id))
    if (state.get().length === 0) window.removeEventListener('beforeunload', stay)
  }
}
