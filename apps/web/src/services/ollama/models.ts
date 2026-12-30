import type { App, LanguageModel, ModelAbility } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { useLocale } from '../../i18n/format'
import { toast, type MenuGroups } from '../../ui'
import { act, actConfirmed, useRead } from '../service'

/** Models leave the memory by themselves, and other programs load them too. */
export const useModels = (app: App) =>
  useRead<{ models: LanguageModel[] }>(app, 'models', {}, { every: 15 })

/** How long a model stays ready after the last question, in minutes. -1: until somebody says so. */
const stays = [30, 240, -1] as const

export function useModelWords() {
  const { t } = useTranslation()
  const locale = useLocale()
  const clock = new Intl.DateTimeFormat(locale, { timeStyle: 'short' })
  return {
    abilities: (all: readonly ModelAbility[]) =>
      all
        .filter((ability) => ability !== 'completion' || all.length === 1)
        .map((ability) => t(`models.abilities.${ability}`))
        .join(', '),
    ready: ({ loaded, remote }: LanguageModel) => {
      if (remote) return t('models.remote')
      if (!loaded) return t('models.notLoaded')
      if (!loaded.until) return t('models.loaded')
      return t('models.loadedUntil', { time: clock.format(new Date(loaded.until)) })
    },
  }
}

/** How much a model thinks first has names of ours only for these. Others stay as the model says. */
const known = ['low', 'medium', 'high', 'max'] as const

/** Whether a model thinks first, in words. Without a value it is as the model does by itself. */
export function useThinkWords() {
  const { t } = useTranslation()
  return (value: boolean | string | null | undefined): string => {
    if (value === undefined || value === null) return t('ui.automatic')
    if (typeof value === 'boolean') return t(value ? 'chat.think.on' : 'chat.think.off')
    const own = known.find((one) => one === value)
    return own ? t(`chat.think.${own}`) : value
  }
}

/** What can be done with a model, wherever it is shown. */
export function useModelActions(app: App) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  /** The one that somebody is asked about. */
  const [asked, setAsked] = useState<{ what: 'copy' | 'delete'; name: string }>()
  const can = (action: string) => app.actions.includes(`model.${action}`)

  const load = (name: string, minutes?: number) =>
    attempt(t('models.failed.load', { name }), async () => {
      await act(app, 'model.load', { name, ...(minutes !== undefined && { minutes }) })
      toast.done(t('models.loading', { name }))
    })
  const unload = (name: string) =>
    attempt(t('models.failed.unload', { name }), () => act(app, 'model.unload', { name }))
  const remove = (name: string) =>
    attempt(t('models.failed.delete', { name }), async () => {
      await actConfirmed(app, { action: 'model.delete', object: name }, { name })
      toast.done(t('models.deleted', { name }))
    })

  const menuOf = ({ name, loaded, remote }: LanguageModel): MenuGroups =>
    [
      {
        label: t('models.keep'),
        entries:
          can('load') && !remote
            ? stays.map((minutes) => ({
                label: t(
                  `models.stay.${minutes === -1 ? 'always' : minutes === 30 ? 'short' : 'long'}`,
                ),
                onSelect: () => void load(name, minutes),
              }))
            : [],
      },
      {
        entries: [
          ...(can('unload') && loaded
            ? [
                {
                  label: t('models.unload'),
                  icon: 'close' as const,
                  onSelect: () => void unload(name),
                },
              ]
            : []),
          ...(can('copy')
            ? [
                {
                  label: t('models.copy'),
                  icon: 'copy' as const,
                  leads: true,
                  onSelect: () => {
                    setAsked({ what: 'copy', name })
                  },
                },
              ]
            : []),
        ],
      },
      {
        entries: can('delete')
          ? [
              {
                label: t('models.delete'),
                icon: 'trash' as const,
                destructive: true,
                leads: true,
                onSelect: () => {
                  setAsked({ what: 'delete', name })
                },
              },
            ]
          : [],
      },
    ].filter(({ entries }) => entries.length > 0)

  return {
    ...{ can, load, unload, remove, menuOf, asked },
    answered: () => {
      setAsked(undefined)
    },
  }
}
export type ModelActions = ReturnType<typeof useModelActions>
