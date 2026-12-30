import type { App, DnsProviders, WebCertificates } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import {
  Button,
  Combobox,
  Disclosure,
  NumberField,
  Select,
  Sheet,
  TextArea,
  TextField,
  toast,
} from '../../ui'
import { act, useRead } from '../service'
import { partsOf } from '../wireguard/addresses'
import styles from './nginx.module.css'

type Way = NonNullable<WebCertificates['way']>
type Field = DnsProviders['providers'][number]['fields'][number]

const isSecret = (name: string) => /TOKEN|KEY|SECRET|PASS/.test(name)
const isAddress = (text: string) => URL.canParse(text) && new URL(text).protocol === 'https:'

/** Who signs the certificates, and how one shows that the names are one's own. */
export function WaySheet({
  app,
  way,
  onClose,
}: {
  app: App
  way: Way | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const providers = useRead<DnsProviders>(app, 'providers').data?.providers ?? []
  const [email, setEmail] = useState(way?.email ?? '')
  const [provider, setProvider] = useState(way?.provider ?? '')
  const [values, setValues] = useState<Record<string, string>>({})
  const [own, setOwn] = useState(Boolean(way?.authority))
  const [authority, setAuthority] = useState(way?.authority ?? '')
  const [root, setRoot] = useState(way?.root ?? '')
  const [resolvers, setResolvers] = useState(way?.resolvers.join(', ') ?? '')
  const [wait, setWait] = useState<number | null>(way?.wait ?? 0)
  const [busy, setBusy] = useState(false)
  const found = providers.find(({ code }) => code === provider)
  const given = provider === way?.provider ? way.given : []
  const isReady = (!own || isAddress(authority)) && wait !== null
  const save = async () => {
    setBusy(true)
    const typed = Object.entries(values)
      .map(([name, value]) => [name, value.trim()] as const)
      .filter(([, value]) => value)
    const worked = await attempt(t('certificates.wayFailed'), () =>
      act(app, 'certificate.way', {
        ...{ authority: own ? authority.trim() : '', root: own ? root.trim() : '' },
        ...{ email: email.trim(), provider, values: Object.fromEntries(typed) },
        ...{ resolvers: partsOf(resolvers), wait: wait ?? 0 },
      }),
    )
    setBusy(false)
    if (!worked) return
    toast.done(t('certificates.waySaved'))
    onClose()
  }
  const fieldOf = ({ name, about }: Field) => (
    <TextField
      key={name}
      label={about || name}
      help={given.includes(name) ? t('certificates.given', { name }) : name}
      code
      autoComplete={isSecret(name) ? 'new-password' : 'off'}
      {...(isSecret(name) && { type: 'password' })}
      spellCheck={false}
      value={values[name] ?? ''}
      onChange={(event) => {
        setValues({ ...values, [name]: event.target.value })
      }}
    />
  )
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('certificates.way')}
      description={t('certificates.wayText')}
      actions={
        <Button
          size="footer"
          look="primary"
          busy={busy}
          disabled={!isReady}
          onClick={() => void save()}
        >
          {t('certificates.saveWay')}
        </Button>
      }
    >
      <div className={styles.fields}>
        <Combobox
          label={t('certificates.provider')}
          help={t('certificates.providerHelp')}
          placeholder={t('certificates.noProvider')}
          value={provider || null}
          options={providers.map(({ code, name }) => ({ value: code, label: name }))}
          onChange={(next) => {
            setProvider(next ?? '')
            setValues({})
          }}
        />
        {found?.fields.map(fieldOf)}
        {found && <p className={styles.explain}>{t('certificates.valuesText')}</p>}
        <TextField
          label={t('certificates.email')}
          help={t('certificates.emailHelp')}
          type="email"
          autoComplete="off"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
          }}
        />
        <Disclosure label={t('web.all')}>
          <div className={styles.fields}>
            <Select
              label={t('certificates.authority')}
              value={own ? 'own' : 'public'}
              onChange={(next) => {
                setOwn(next === 'own')
              }}
              options={[
                { value: 'public', label: "Let's Encrypt" },
                { value: 'own', label: t('certificates.otherAuthority') },
              ]}
            />
            {own && (
              <>
                <TextField
                  label={t('certificates.directory')}
                  help={t('certificates.directoryHelp')}
                  error={
                    authority && !isAddress(authority) ? t('certificates.badDirectory') : undefined
                  }
                  code
                  autoComplete="off"
                  spellCheck={false}
                  value={authority}
                  onChange={(event) => {
                    setAuthority(event.target.value)
                  }}
                />
                <TextArea
                  label={t('certificates.root')}
                  help={t('certificates.rootHelp')}
                  code
                  rows={5}
                  spellCheck={false}
                  value={root}
                  onChange={(event) => {
                    setRoot(event.target.value)
                  }}
                />
              </>
            )}
            <TextField
              label={t('certificates.resolvers')}
              help={t('certificates.resolversHelp')}
              code
              autoComplete="off"
              spellCheck={false}
              value={resolvers}
              onChange={(event) => {
                setResolvers(event.target.value)
              }}
            />
            <NumberField
              label={t('certificates.wait')}
              help={t('certificates.waitHelp')}
              unit="s"
              min={0}
              max={3600}
              value={wait}
              onChange={setWait}
            />
            {found?.more.map(fieldOf)}
          </div>
        </Disclosure>
      </div>
    </Sheet>
  )
}
