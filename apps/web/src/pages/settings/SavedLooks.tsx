import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NameDialog } from '../../app/NameDialog'
import {
  setPreferences,
  usePreferences,
  usePreferenceState,
  type SavedLook,
} from '../../app/preferences'
import { useProblems } from '../../app/problems'
import { saveFile } from '../../app/saveFile'
import { useViewer } from '../../app/session'
import { call } from '../../server/api'
import { askAgain } from '../../server/queries'
import { Button, Menu, toast } from '../../ui'
import { newId } from '../home/layout'
import { has, useSavedLooks } from './LookChoices'
import { isSameLook, wholeLook } from './looks'
import styles from './settings.module.css'

/** Keeps the look that is on now under a name, and shares it (docs/CUSTOMISING.md section 2). */
export function SavedLooks() {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { admin } = useViewer()
  const now = usePreferences()
  const { isLocked } = usePreferenceState()
  const { own, offered, all } = useSavedLooks()
  const [asking, setAsking] = useState(false)
  const active = all.find(({ look }) => isSameLook(look, now))
  const isMine = active && has(own, active.id)
  const isOffered = active && has(offered, active.id)

  const offer = (looks: readonly SavedLook[]) =>
    attempt(t('defaults.notSaved'), async () => {
      await call('PATCH', '/defaults', { preferences: { looks: looks.length > 0 ? looks : null } })
      await askAgain('/defaults')
    })

  return (
    <div className={styles.saved}>
      {active ? (
        <Menu
          align="start"
          trigger={
            <Button size="small">{t('appearance.lookActions', { name: active.name })}</Button>
          }
          groups={[
            {
              entries: [
                {
                  label: t('appearance.exportLook'),
                  icon: 'arrow-down',
                  onSelect: () => {
                    const { name, look } = active
                    const content = {
                      ...{ app: 'let-there-be', version: 1, kind: 'look', name },
                      preferences: look,
                    }
                    const text = `${JSON.stringify(content, null, 2)}\n`
                    saveFile('let-there-be-look.json', 'application/json', text)
                  },
                },
                ...(admin
                  ? [
                      {
                        label: t(isOffered ? 'appearance.withdraw' : 'appearance.offer'),
                        icon: 'users' as const,
                        onSelect: () => {
                          void offer(
                            isOffered
                              ? offered.filter(({ id }) => id !== active.id)
                              : [...offered, active],
                          ).then((worked) => {
                            if (!worked) return
                            // It would otherwise be gone for whoever made it.
                            if (isOffered && !isMine) setPreferences({ looks: [...own, active] })
                            toast.done(t(isOffered ? 'appearance.withdrawn' : 'appearance.offered'))
                          })
                        },
                      },
                    ]
                  : []),
                ...(isMine
                  ? [
                      {
                        label: t('appearance.removeLook'),
                        icon: 'trash' as const,
                        destructive: true,
                        onSelect: () => {
                          const left = own.filter(({ id }) => id !== active.id)
                          setPreferences({ looks: left.length > 0 ? left : null })
                          toast.done(t('appearance.lookRemoved', { name: active.name }), {
                            undo: () => {
                              setPreferences({ looks: own })
                            },
                          })
                        },
                      },
                    ]
                  : []),
              ],
            },
          ]}
        />
      ) : (
        <Button
          size="small"
          disabled={isLocked('looks') || own.length >= 20}
          onClick={() => {
            setAsking(true)
          }}
        >
          {t('appearance.saveLook')}
        </Button>
      )}
      {asking && (
        <NameDialog
          title={t('appearance.saveLook')}
          description={t('appearance.saveLookText')}
          confirm={t('appearance.saveLook')}
          onClose={() => {
            setAsking(false)
          }}
          onName={(name) => {
            const look = wholeLook(now)
            setPreferences({ looks: [...own, { id: newId('own-'), name: name.trim(), look }] })
            return Promise.resolve(true)
          }}
        />
      )}
    </div>
  )
}
