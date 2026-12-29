import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useList, type SavedFilter } from '../../app/lists'
import { NameDialog } from '../../app/NameDialog'
import { Button, Menu, toast } from '../../ui'
import { newId } from '../home/layout'

type Values = SavedFilter['values']

/** Filters under a name. Nothing to see until there is one to save or to use. */
export function SavedFilters({
  list,
  now,
  onChoose,
}: {
  list: string
  /** What is filtered by at the moment, without what is empty. */
  now: Values
  onChoose: (values: Values) => void
}) {
  const { t } = useTranslation()
  const { filters, saveFilters } = useList(list)
  const [asking, setAsking] = useState(false)
  const isFiltered = Object.keys(now).length > 0
  const canSave = isFiltered && saveFilters !== undefined && filters.length < 50
  if (filters.length === 0 && !canSave) return null
  return (
    <>
      <Menu
        trigger={<Button icon="save">{t('activity.savedFilters')}</Button>}
        groups={[
          ...(filters.length > 0
            ? [
                {
                  entries: filters.map(({ name, values }) => ({
                    label: name,
                    onSelect: () => {
                      onChoose(values)
                    },
                  })),
                },
              ]
            : []),
          {
            entries: [
              {
                label: t('activity.saveFilter'),
                icon: 'plus',
                disabled: !canSave,
                leads: true,
                onSelect: () => {
                  setAsking(true)
                },
              },
            ],
          },
          ...(filters.length > 0 && saveFilters
            ? [
                {
                  entries: filters.map((filter) => ({
                    label: t('activity.removeFilter', { name: filter.name }),
                    icon: 'trash' as const,
                    destructive: true,
                    onSelect: () => {
                      saveFilters(filters.filter(({ id }) => id !== filter.id))
                      toast.done(t('activity.filterRemoved', { name: filter.name }), {
                        undo: () => {
                          saveFilters(filters)
                        },
                      })
                    },
                  })),
                },
              ]
            : []),
        ]}
      />
      {asking && saveFilters && (
        <NameDialog
          title={t('activity.saveFilter')}
          description={t('activity.saveFilterText')}
          confirm={t('activity.saveFilter')}
          onClose={() => {
            setAsking(false)
          }}
          onName={(name) => {
            saveFilters([...filters, { id: newId('own-'), name: name.trim(), values: now }])
            return Promise.resolve(true)
          }}
        />
      )}
    </>
  )
}
