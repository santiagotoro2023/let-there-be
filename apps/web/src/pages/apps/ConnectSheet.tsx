import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addApp } from '../../sample/added'
import type { CatalogueEntry } from '../../sample/catalogue'
import { Button, cx, Icon, Select, Sheet, Switch, Row, TextField, toast } from '../../ui'
import styles from './apps.module.css'

/** What the sample service allows the key it is given. */
const permissions = [
  { id: 'read', granted: true },
  { id: 'change', granted: true },
  { id: 'users', granted: false },
] as const

const fingerprint = '3A:7F:0C:91:5E:22:B8:4D:16:E0:7B:9A:C3:58:F1:64'

type State = 'address' | 'checking' | 'answered' | 'testing' | 'tested'

/** "I already have it" (docs/SCREENS.md section 6): one question after the other in one sheet. */
export function ConnectSheet({
  open,
  onClose,
  entry,
}: {
  open: boolean
  onClose: () => void
  /** Known from the catalogue. Without it: any web app. */
  entry?: CatalogueEntry
}) {
  const { t } = useTranslation()
  const [state, setState] = useState<State>('address')
  const navigate = useNavigate()
  const [address, setAddress] = useState('')
  const [title, setTitle] = useState(entry?.name ?? '')
  const [problem, setProblem] = useState<string>()
  const [trusted, setTrusted] = useState(false)
  const [secret, setSecret] = useState('')
  const [access, setAccess] = useState<'admins' | 'family' | 'everyone'>('admins')

  const close = () => {
    onClose()
    setState('address')
    setAddress('')
    setTitle(entry?.name ?? '')
    setProblem(undefined)
    setTrusted(false)
    setSecret('')
  }

  const check = () => {
    let host: string
    try {
      host = new URL(/^https?:\/\//.test(address) ? address : `https://${address}`).host
    } catch {
      setProblem(t('connect.wrong'))
      return
    }
    setProblem(undefined)
    setState('checking')
    window.setTimeout(() => {
      // In the prototype, addresses that end in .invalid do not answer.
      const answers = !host.endsWith('.invalid')
      setState(answers ? 'answered' : 'address')
      if (!answers) setProblem(t('connect.silent', { host }))
    }, 700)
  }

  const test = () => {
    setState('testing')
    window.setTimeout(() => {
      setState('tested')
    }, 700)
  }

  const answered = state === 'answered' || state === 'testing' || state === 'tested'
  const shown = entry?.name ?? t('connect.anyName')

  return (
    <Sheet
      open={open}
      onClose={close}
      title={entry ? t('connect.title', { name: entry.name }) : t('connect.titleAny')}
      description={t('connect.text')}
      actions={
        <>
          <Button size="footer" onClick={close}>
            {t('ui.cancel')}
          </Button>
          {!answered && (
            <Button
              size="footer"
              look="primary"
              busy={state === 'checking'}
              disabled={!address.trim()}
              onClick={check}
            >
              {t('connect.check')}
            </Button>
          )}
          {(state === 'answered' || state === 'testing') && (
            <Button
              size="footer"
              look="primary"
              busy={state === 'testing'}
              disabled={!trusted || !secret}
              onClick={test}
            >
              {t('connect.test')}
            </Button>
          )}
          {state === 'tested' && (
            <Button
              size="footer"
              look="primary"
              disabled={!title.trim()}
              onClick={() => {
                const app = title.trim()
                const id = entry?.id ?? app.toLowerCase().replace(/[^\p{L}\d]+/gu, '-')
                addApp({
                  id,
                  name: app,
                  address: address.trim().replace(/^https?:\/\//, ''),
                  category: entry?.category ?? 'other',
                })
                close()
                toast.done(t('connect.added', { name: app }))
                void navigate({ to: '/a/$app', params: { app: id } })
              }}
            >
              {t('connect.add')}
            </Button>
          )}
        </>
      }
    >
      <form
        className={styles.fields}
        onSubmit={(event) => {
          event.preventDefault()
          if (!answered && address.trim()) check()
        }}
      >
        <TextField
          label={t('connect.address')}
          help={t('connect.addressHelp')}
          placeholder="10.0.0.12:8096"
          code
          value={address}
          error={problem}
          disabled={state === 'checking'}
          onChange={(event) => {
            setAddress(event.target.value)
            setState('address')
            setProblem(undefined)
          }}
        />
        {answered && (
          <>
            <div className={styles.check}>
              <Row
                title={t('connect.certificate')}
                description={t('connect.certificateText')}
                end={<Switch label={t('connect.trust')} checked={trusted} onChange={setTrusted} />}
              />
              <p className={styles.fingerprint}>{fingerprint}</p>
            </div>
            <TextField
              label={t('connect.key')}
              help={t('connect.keyHelp', { name: shown })}
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(event) => {
                setSecret(event.target.value)
                setState('answered')
              }}
            />
          </>
        )}
        {state === 'tested' && (
          <>
            <ul className={styles.can}>
              {permissions.map(({ id, granted }) => (
                <li key={id}>
                  <span className={cx(styles.sign, granted ? styles.yes : styles.no)}>
                    <Icon name={granted ? 'check' : 'warning-diamond'} size={16} />
                  </span>
                  {t(`connect.${granted ? 'granted' : 'denied'}.${id}`)}
                </li>
              ))}
            </ul>
            <TextField
              label={t('apps.name')}
              value={title}
              error={title.trim() ? undefined : t('apps.nameMissing')}
              onChange={(event) => {
                setTitle(event.target.value)
              }}
            />
            <Select
              label={t('apps.access')}
              help={t('apps.accessHelp')}
              value={access}
              onChange={setAccess}
              options={(['admins', 'family', 'everyone'] as const).map((value) => ({
                value,
                label: t(`apps.accesses.${value}`),
              }))}
            />
          </>
        )}
      </form>
    </Sheet>
  )
}
