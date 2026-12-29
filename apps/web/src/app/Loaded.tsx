import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, EmptyState, SkeletonRows } from '../ui'
import { useProblems } from './problems'

/** The three states of everything that comes from the server: on its way, here, or not to be had. */
export function Loaded<Data>({
  from,
  rows,
  children,
}: {
  from: UseQueryResult<Data>
  rows?: number
  children: (data: Data) => ReactNode
}) {
  const { t } = useTranslation()
  const { say } = useProblems()
  // Old data is better than none while the server is away.
  if (from.data !== undefined) return children(from.data)
  if (!from.isError) return <SkeletonRows {...(rows !== undefined && { rows })} />
  return (
    <EmptyState
      title={t('problems.notLoaded')}
      text={say(from.error)}
      action={
        <Button look="primary" onClick={() => void from.refetch()}>
          {t('problems.again')}
        </Button>
      }
    />
  )
}
