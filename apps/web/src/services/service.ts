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

/** A harmless one that answers with something that is shown once and never again. */
export async function tell(app: App, action: string, input: object): Promise<string> {
  const path = `/apps/${app.id}/actions/${action}`
  const { told = '' } = await call<{ told?: string }>('POST', path, input)
  await askAgain(`/apps/${app.id}`)
  return told
}

interface Deed {
  action: string
  /** The ID of what it is done to. */
  object: string
  typed?: string
}

/** The same after a dialog. */
export const actConfirmed = async (app: App, deed: Deed, input: object) =>
  (await confirmed(app, deed, input)).task
/** One that answers with something that is shown once and never again. */
export const actTold = async (app: App, deed: Deed, input: object) =>
  (await confirmed(app, deed, input)).told

async function confirmed(
  app: App,
  { action, object, typed }: Deed,
  input: object,
): Promise<{ task?: string; told?: string }> {
  const deed = {
    action: `${app.connector}.${action}` as AppActivity,
    object: `${app.id}/${object}`,
    ...(typed !== undefined && { typed }),
  }
  const path = `/apps/${app.id}/actions/${action}`
  const answer = await callConfirmed<{ task?: string; told?: string }>(deed, 'POST', path, input)
  await askAgain(`/apps/${app.id}`, ...(answer.task ? ['/tasks'] : []))
  return answer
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
