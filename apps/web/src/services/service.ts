import type { App, AppActivity, TaskDetails } from '@let-there-be/shared'
import { call, callConfirmed, Refused } from '../server/api'
import { askAgain, useServer, type Asking } from '../server/queries'

/** One of the reads that the app's connector offers. */
export const useRead = <Reply>(
  app: App,
  read: string,
  query: Record<string, string> = {},
  options?: Asking,
) => {
  const asked = new URLSearchParams(query).toString()
  return useServer<Reply>(`/apps/${app.id}/reads/${read}${asked && `?${asked}`}`, options)
}

/** The same once, when somebody asks for it, and with a question of any length. */
export const ask = <Reply>(app: App, read: string, question: object): Promise<Reply> =>
  call('POST', `/apps/${app.id}/reads/${read}`, question)

/** Does one of the actions of the app. Gives back the task, if it is a long one. */
export async function act(app: App, action: string, input: object): Promise<string | undefined> {
  const path = `/apps/${app.id}/actions/${action}`
  const { task } = await call<{ task?: string }>('POST', path, input)
  await askAgain(`/apps/${app.id}`, ...(task ? ['/tasks'] : []))
  return task
}

/** The same after a dialog. `object` is the ID of what it is done to. */
export async function actConfirmed(
  app: App,
  { action, object, typed }: { action: string; object: string; typed?: string },
  input: object,
): Promise<string | undefined> {
  const deed = {
    action: `${app.connector}.${action}` as AppActivity,
    object: `${app.id}/${object}`,
    ...(typed !== undefined && { typed }),
  }
  const path = `/apps/${app.id}/actions/${action}`
  const { task } = await callConfirmed<{ task?: string }>(deed, 'POST', path, input)
  await askAgain(`/apps/${app.id}`, ...(task ? ['/tasks'] : []))
  return task
}

/** Waits for a task that somebody watches. It goes on without them too. */
export async function finished(task: string): Promise<void> {
  for (;;) {
    const { state, problem } = await call<TaskDetails>('GET', `/tasks/${task}`)
    if (state === 'done') return
    if (problem) throw new Refused({ code: problem.code, detail: problem.detail })
    if (state === 'undone') throw new Refused({ code: 'conflict' })
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
}
