import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { saveFile } from '../../app/saveFile'
import { Button, Dialog, QrCode, Segmented } from '../../ui'
import styles from './wireguard.module.css'

const systems = ['phone', 'computer', 'linux'] as const
export type System = (typeof systems)[number]

/** WireGuard makes the name of its connection out of that of the file, and takes 15 letters. */
export const fileName = (device: string) =>
  `${
    device
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 15)
      .replace(/-$/, '') || 'vpn'
  }.conf`

/** The one time that a device's configuration can be seen. */
export function DeviceFile({
  device,
  text,
  onClose,
}: {
  device: string
  text: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [system, setSystem] = useState<System>('phone')
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('vpn.file.title', { name: device })}
      description={t('vpn.file.text')}
      actions={
        <Button size="footer" look="primary" onClick={onClose}>
          {t('vpn.file.done')}
        </Button>
      }
    >
      <DeviceFileContent device={device} text={text} system={system} onSystem={setSystem} />
    </Dialog>
  )
}

export function DeviceFileContent({
  device,
  text,
  system,
  onSystem,
}: {
  device: string
  text: string
  system: System
  onSystem: (system: System) => void
}) {
  const { t } = useTranslation()
  return (
    <div className={styles.file}>
      <Segmented
        label={t('vpn.file.system')}
        value={system}
        onChange={onSystem}
        options={systems.map((value) => ({ value, label: t(`vpn.file.systems.${value}`) }))}
      />
      <ol className={styles.how}>
        {(['one', 'two', 'three'] as const).map((step) => (
          <li key={step}>{t(`vpn.file.how.${system}.${step}`, { file: fileName(device) })}</li>
        ))}
      </ol>
      {system === 'phone' ? (
        <QrCode text={text} label={t('vpn.file.qr')} size={240} />
      ) : (
        <div>
          <Button
            icon="download"
            onClick={() => {
              saveFile(fileName(device), 'text/plain', text)
            }}
          >
            {t('vpn.file.save')}
          </Button>
        </div>
      )}
    </div>
  )
}
