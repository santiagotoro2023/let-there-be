import type { Grant, Group, Invitation, Person, Role } from '@let-there-be/shared'
import { QueryClient, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useViewer } from '../app/session'
import { call, refusal } from './api'

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // A no stays a no. Only a lost connection is worth another try.
      retry: (count, error) => count < 3 && refusal(error)?.code === 'offline',
    },
  },
})

/** Reads from the server and keeps it. Whoever looks through other eyes gets their own answers. */
export function useServer<Reply>(path: string): UseQueryResult<Reply> {
  const { me } = useViewer()
  return useQuery(
    { queryKey: [path, me.id, me.role.id, me.viewingAs], queryFn: () => call<Reply>('GET', path) },
    client,
  )
}

/** After a change: what is on the page asks again, everything else when it is next opened. */
export const askAgain = (...paths: readonly string[]): Promise<unknown> =>
  Promise.all(paths.map((path) => client.invalidateQueries({ queryKey: [path] })))

export const usePeople = () => useServer<{ people: Person[]; invitations: Invitation[] }>('/people')
export const useRoles = () =>
  useServer<{ roles: Role[]; groups: Group[]; grants: Grant[] }>('/roles')
