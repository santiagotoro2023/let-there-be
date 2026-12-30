import type { App, NewCertificate, WebCertificates } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { Button, RadioGroup, Sheet, TextArea, TextField, toast } from '../../ui'
import { act } from '../service'
import { partsOf } from '../wireguard/addresses'
import { shortName, useFetching } from './certificates'
import styles from './nginx.module.css'
import { isSiteName } from './siteDraft'

interface Props {
  app: App
  all: WebCertificates
  onClose: () => void
}

export function NewCertificateSheet({ app, all: { certificates, way }, onClose }: Props) {
  const { t } = useTranslation()
  const fetch = useFetching(app)
  const [text, setText] = useState('')
  const [how, setHow] = useState<NewCertificate['how']>(way?.provider ? 'dns' : 'http')
  const [busy, setBusy] = useState(false)
  const names = [...new Set(partsOf(text.toLowerCase()))]
  const wrong = names.find((one) => !isSiteName(one))
  // Port 80 only proves a name that has an address. A star has none.
  const isStarred = how === 'http' && names.some((one) => one.startsWith('*'))
  const isReady = names.length > 0 && wrong === undefined && !isStarred
  const get = async () => {
    setBusy(true)
    const name = shortName(
      names,
      certificates.map((one) => one.name),
    )
    await fetch('certificate.get', { name, names, how }, onClose)
    setBusy(false)
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('certificates.new')}
      description={t('certificates.newText')}
      actions={
        <Button
          size="footer"
          look="primary"
          busy={busy}
          disabled={!isReady}
          onClick={() => void get()}
        >
          {t('certificates.get')}
        </Button>
      }
    >
      <div className={styles.fields}>
        <TextField
          label={t('web.names')}
          help={t('certificates.namesHelp')}
          error={
            wrong !== undefined
              ? t('web.badName', { name: wrong })
              : isStarred
                ? t('certificates.starred')
                : undefined
          }
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
        />
        <RadioGroup<NewCertificate['how']>
          label={t('certificates.proof')}
          value={how}
          onChange={setHow}
          options={[
            {
              ...{ value: 'dns', label: t('certificates.dns'), disabled: !way?.provider },
              hint: t(way?.provider ? 'certificates.dnsText' : 'certificates.dnsMissing'),
            },
            { value: 'http', label: t('certificates.http'), hint: t('certificates.httpText') },
          ]}
        />
      </div>
    </Sheet>
  )
}

const hasLine = (text: string, what: string) =>
  new RegExp(`-----BEGIN (\\w+ )?${what}-----`).test(text)

/** @param props.name Of the one that this takes the place of. */
export function BringSheet({
  app,
  all: { certificates },
  name: replaced,
  onClose,
}: Props & { name: string | undefined }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [typed, setTyped] = useState('')
  const [chain, setChain] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const name = replaced ?? typed.trim().toLowerCase()
  const isTaken = !replaced && certificates.some((one) => one.name === name)
  const isName = /^[a-z\d][a-z\d.-]{0,79}$/.test(name) && !name.includes('..')
  const isReady = isName && !isTaken && hasLine(chain, 'CERTIFICATE') && hasLine(key, 'PRIVATE KEY')
  const wrong = (text: string, what: string) =>
    text.trim() && !hasLine(text, what)
      ? t('hosts.proof.wrong', { line: `-----BEGIN ${what}-----` })
      : undefined
  const bring = async () => {
    setBusy(true)
    const worked = await attempt(t('certificates.notBrought'), () =>
      act(app, 'certificate.bring', { name, chain, key }),
    )
    setBusy(false)
    if (!worked) return
    toast.done(t('certificates.brought'))
    onClose()
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={t(replaced ? 'certificates.replace' : 'certificates.bring')}
      description={t('certificates.bringText')}
      actions={
        <Button
          size="footer"
          look="primary"
          busy={busy}
          disabled={!isReady}
          onClick={() => void bring()}
        >
          {t('certificates.save')}
        </Button>
      }
    >
      <div className={styles.fields}>
        {!replaced && (
          <TextField
            label={t('certificates.name')}
            help={t('certificates.nameHelp')}
            error={
              isTaken
                ? t('certificates.nameTaken')
                : typed && !isName
                  ? t('certificates.badName')
                  : undefined
            }
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value)
            }}
          />
        )}
        <TextArea
          label={t('hosts.proof.certificate')}
          help={t('hosts.proof.certificateHelp')}
          error={wrong(chain, 'CERTIFICATE')}
          code
          rows={8}
          spellCheck={false}
          value={chain}
          onChange={(event) => {
            setChain(event.target.value)
          }}
        />
        <TextArea
          label={t('hosts.proof.key')}
          help={t('certificates.keyHelp')}
          error={wrong(key, 'PRIVATE KEY')}
          code
          rows={8}
          spellCheck={false}
          autoComplete="off"
          value={key}
          onChange={(event) => {
            setKey(event.target.value)
          }}
        />
      </div>
    </Sheet>
  )
}
