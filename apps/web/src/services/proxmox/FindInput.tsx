import type { App, HostChoice, HostFindKind } from '@let-there-be/shared'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { Button, RadioGroup } from '../../ui'
import { ask } from '../service'
import { useMachineWords } from './machines'
import type { Find } from './picks'
import styles from './proxmox.module.css'

type Found = { at: string } & ({ choices: HostChoice[] } | { problem: string })

/**
 * A field that can also be typed, with a button that lets the host look for what fits. It looks only
 * when it is told to, because it knocks at another machine for it.
 */
export function FindInput({
  app,
  node,
  find: { kind, from },
  values,
  label,
  value,
  onChange,
  children,
}: {
  app: App
  node: string
  find: Find
  /** Of the whole form: it needs the address from there. */
  values: Readonly<Record<string, string | null | undefined>>
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const { size } = useMachineWords()
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<Found>()
  const at = from ? (values[from] ?? '').trim() : ''
  // With another address, what was found says nothing any more.
  const now = found?.at === at ? found : undefined
  const look = async () => {
    setBusy(true)
    try {
      const question = { node, kind, ...(at && { at }) }
      const { choices } = await ask<{ choices: HostChoice[] }>(app, 'find', question)
      setFound({ at, choices })
      const [first] = choices
      if (first && choices.length === 1 && value === '') onChange(first.value)
    } catch (error) {
      setFound({ at, problem: say(error) })
    } finally {
      setBusy(false)
    }
  }
  const hintOf = ({ free, text }: HostChoice) => {
    if (free !== undefined) return t('entries.find.free', { size: size(free) })
    if (kind !== 'nfs') return text
    // So an NFS server says whom it lets in.
    return text === '*' ? t('entries.find.everybody') : t('entries.find.only', { who: text })
  }
  return (
    <div className={styles.fields}>
      {children}
      <div>
        <Button
          size="small"
          icon="search"
          busy={busy}
          disabled={Boolean(from) && at === ''}
          onClick={() => void look()}
        >
          {t('entries.find.do')}
        </Button>
      </div>
      <div
        role="status"
        className={
          now && ('problem' in now || now.choices.length === 0) ? undefined : 'visuallyHidden'
        }
      >
        {now && 'problem' in now && <p className={styles.explain}>{now.problem}</p>}
        {now && 'choices' in now && now.choices.length === 0 && (
          <p className={styles.explain}>
            {t(`entries.find.none.${from ? (secretive(kind) ?? 'there') : 'here'}`)}
          </p>
        )}
      </div>
      {now && 'choices' in now && now.choices.length > 0 && (
        <RadioGroup
          label={t('entries.find.found', { what: label })}
          value={value}
          onChange={onChange}
          options={now.choices.map((one) => ({
            ...{ value: one.value, label: one.name },
            hint: hintOf(one),
          }))}
        />
      )}
    </div>
  )
}

/** Some servers tell strangers nothing. We ask without a password (docs/services/proxmox.md). */
const secretive = (kind: HostFindKind) => (kind === 'cifs' ? 'shares' : undefined)
