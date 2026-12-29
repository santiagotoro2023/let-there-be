import type {
  CatalogueEntry,
  ActivityFilter,
  ActivityPage,
  Grant,
  Group,
  Invitation,
  Person,
  Role,
} from '@let-there-be/shared'
import {
  QueryClient,
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query'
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

export interface Asking {
  every?: number
  keep?: boolean
  off?: boolean
}

/**
 * Reads from the server and keeps it. Whoever looks through other eyes gets their own answers.
 * @param options.every In seconds, for what changes without anybody here doing something.
 * @param options.off There is nothing to ask yet.
 * @param options.keep While another path loads, the last answer stays: for a list that is searched.
 */
export function useServer<Reply>(
  path: string,
  { every, keep, off }: Asking = {},
): UseQueryResult<Reply> {
  const { me } = useViewer()
  return useQuery(
    {
      queryKey: [path, me.id, me.role.id, me.viewingAs],
      queryFn: () => call<Reply>('GET', path),
      enabled: !off,
      ...(every && { refetchInterval: every * 1000 }),
      ...(keep && { placeholderData: keepPreviousData }),
    },
    client,
  )
}

/** After a change: what is on the page asks again, everything else when it is next opened. */
export const askAgain = (...paths: readonly string[]): Promise<unknown> =>
  client.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      typeof key === 'string' &&
      // What belongs to one of them changes with the list: `/apps/films/settings` with `/apps`.
      paths.some(
        (path) => key === path || (/^[/?]/.test(key.slice(path.length)) && key.startsWith(path)),
      ),
  })

/** After a time without news. */
export const askEverythingAgain = (): Promise<unknown> => client.invalidateQueries()

export const usePeople = () => useServer<{ people: Person[]; invitations: Invitation[] }>('/people')
export const useRoles = () =>
  useServer<{ roles: Role[]; groups: Group[]; grants: Grant[] }>('/roles')

/** Everything that can be added. Changes only with a new version. */
export const useCatalogue = () => useServer<{ apps: CatalogueEntry[] }>('/catalogue')

/** What is asked of the activity log. Everything goes into an address, so everything is text. */
export type ActivityQuery = Partial<Record<Exclude<keyof ActivityFilter, 'before'>, string>>

const activityPath = (query: ActivityQuery & { before?: string }): string => {
  const asked = Object.entries(query).filter(([, value]) => value !== '')
  return `/activity?${new URLSearchParams(asked).toString()}`
}

/** The last few entries, for a card. */
export const useRecentActivity = (query: ActivityQuery) =>
  useServer<ActivityPage>(activityPath({ limit: '5', ...query }))

/** The whole log, part by part. While a new filter loads, the old lines stay. */
export function useActivity(query: ActivityQuery) {
  const { me } = useViewer()
  return useInfiniteQuery(
    {
      queryKey: ['/activity', me.id, me.role.id, me.viewingAs, query],
      queryFn: ({ pageParam }) =>
        call<ActivityPage>('GET', activityPath({ ...query, before: pageParam })),
      initialPageParam: '',
      getNextPageParam: ({ next }) => next,
      placeholderData: keepPreviousData,
      // Things happen all the time: opening the page shows what is new.
      staleTime: 0,
    },
    client,
  )
}

/** Every entry that fits, for a file. */
export async function allActivity(query: ActivityQuery): Promise<ActivityPage['entries']> {
  const entries: ActivityPage['entries'] = []
  let before: string | null = ''
  while (before !== null) {
    const page: ActivityPage = await call('GET', activityPath({ ...query, limit: '500', before }))
    entries.push(...page.entries)
    before = page.next
  }
  return entries
}
