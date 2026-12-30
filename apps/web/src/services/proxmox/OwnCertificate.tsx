import type { App } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, ConfirmDialog, Sheet, TextArea } from '../../ui'
import { actConfirmed } from '../service'
import { useMachineActions } from './machines'
import styles from './proxmox.module.css'

const isPem = (text: string, what: string) =>
  text.includes(`-----BEGIN ${what}`) ||
  (what === 'PRIVATE KEY' && /BEGIN \w+ PRIVATE KEY/.test(text))

/** For the pages of the host: one that browsers trust, or back to the one that Proxmox has made. */
export function OwnCertificate({ app, node, isOwn }: { app: App; node: string; isOwn: boolean }) {
  const { t } = useTranslation()
  const { follow } = useMachineActions(app)
  const [open, setOpen] = useState<'set' | 'remove'>()
  const [certificates, setCertificates] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const isReady = isPem(certificates, 'CERTIFICATE') && isPem(key, 'PRIVATE KEY')
  const close = () => {
    setOpen(undefined)
    setCertificates('')
    setKey('')
  }
  const set = async () => {
    if (!isReady || busy) return
    setBusy(true)
    await follow(t('hosts.proof.failed'), t('hosts.proof.done'), async () => {
      const deed = { action: 'certificate.set', object: node }
      await actConfirmed(app, deed, { node, certificates, key })
      close()
      return undefined
    })
    setBusy(false)
  }
  const wrong = (text: string, what: 'CERTIFICATE' | 'PRIVATE KEY') =>
    text.trim() !== '' && !isPem(text, what)
      ? t('hosts.proof.wrong', { line: `-----BEGIN ${what}-----` })
      : undefined
  return (
    <>
      {isOwn && (
        <Button
          onClick={() => {
            setOpen('remove')
          }}
        >
          {t('hosts.proof.remove')}
        </Button>
      )}
      <Button
        look="primary"
        onClick={() => {
          setOpen('set')
        }}
      >
        {t('hosts.proof.set')}
      </Button>
      {open === 'set' && (
        <Sheet
          open
          onClose={close}
          title={t('hosts.proof.set')}
          description={t('hosts.proof.text')}
          actions={
            <>
              <Button size="footer" onClick={close}>
                {t('ui.cancel')}
              </Button>
              <Button
                size="footer"
                look="primary"
                busy={busy}
                disabled={!isReady}
                onClick={() => void set()}
              >
                {t('hosts.proof.use')}
              </Button>
            </>
          }
        >
          <div className={styles.fields}>
            <TextArea
              label={t('hosts.proof.certificate')}
              help={t('hosts.proof.certificateHelp')}
              error={wrong(certificates, 'CERTIFICATE')}
              code
              rows={8}
              spellCheck={false}
              value={certificates}
              onChange={(event) => {
                setCertificates(event.target.value)
              }}
            />
            <TextArea
              label={t('hosts.proof.key')}
              help={t('hosts.proof.keyHelp')}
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
      )}
      {open === 'remove' && (
        <ConfirmDialog
          open
          destructive
          onClose={close}
          title={t('hosts.proof.ask')}
          description={t('hosts.proof.askText')}
          confirm={t('hosts.proof.remove')}
          onConfirm={() => {
            close()
            void follow(t('hosts.proof.failed'), t('hosts.proof.done'), () =>
              actConfirmed(app, { action: 'certificate.remove', object: node }, { node }),
            )
          }}
        />
      )}
    </>
  )
}
