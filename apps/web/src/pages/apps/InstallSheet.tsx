import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addressOf, free, type CatalogueEntry } from '../../sample/catalogue'
import { useHouse } from '../../sample/house'
import { useSetup } from '../../sample/setup'
import { install } from '../../sample/tasks'
import { Button, Disclosure, NumberField, Select, Sheet, Switch, Row, TextField } from '../../ui'
import styles from './apps.module.css'

/** Everything is filled in. Most people only press "Install". */
export function InstallSheet({ entry, onClose }: { entry: CatalogueEntry; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { apps, scenario } = useHouse()
  const setup = useSetup()
  const domain = scenario === 'first' ? setup.domain : 'example.ch'
  const [name, setName] = useState(entry.name)
  const [address, setAddress] = useState(addressOf(entry.id, domain))
  const [data, setData] = useState<'tank' | 'local'>('tank')
  const [access, setAccess] = useState<'admins' | 'family' | 'everyone'>('admins')
  const [memory, setMemory] = useState<number | null>(entry.needs.memory)
  const [backup, setBackup] = useState(true)

  const taken = apps.find((app) => app.address === address.trim())
  const nameError = name.trim() ? undefined : t('apps.nameMissing')
  // Without a domain there is nothing to choose.
  const addressError = !domain
    ? undefined
    : taken
      ? t('apps.addressTaken', { name: taken.name })
      : /^([a-z\d]([a-z\d-]*[a-z\d])?\.)+[a-z]{2,}$/.test(address.trim())
        ? undefined
        : t('apps.addressWrong', { example: `${entry.id}.${domain}` })
  const memoryError =
    memory === null || memory < entry.needs.memory
      ? t('apps.memoryLow', { needs: entry.needs.memory })
      : memory > free.memory
        ? t('apps.memoryHigh', { free: free.memory })
        : undefined

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('apps.installName', { name: entry.name })}
      description={t('apps.installText')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            disabled={Boolean(nameError ?? addressError ?? memoryError)}
            onClick={() => {
              install({ app: entry.id, name: name.trim(), address: address.trim() })
              void navigate({ to: '/add/$id/progress', params: { id: entry.id } })
            }}
          >
            {t('apps.install')}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        <TextField
          label={t('apps.name')}
          value={name}
          error={nameError}
          onChange={(event) => {
            setName(event.target.value)
          }}
        />
        <TextField
          label={t('apps.address')}
          help={t(domain ? 'apps.addressHelp' : 'apps.addressNoDomain')}
          disabled={!domain}
          code
          value={address}
          error={addressError}
          onChange={(event) => {
            setAddress(event.target.value)
          }}
        />
        <Select
          label={t('apps.dataPlace')}
          value={data}
          onChange={setData}
          options={[
            { value: 'tank', label: t('apps.places.tank') },
            { value: 'local', label: t('apps.places.local') },
          ]}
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
        <Disclosure label={t('ui.advanced')}>
          <div className={styles.fields}>
            <NumberField
              label={t('home.memory')}
              unit="GiB"
              value={memory}
              onChange={setMemory}
              min={1}
              max={128}
              error={memoryError}
              help={t('apps.memoryHelp', { host: free.host, free: free.memory })}
            />
            <Row
              title={t('apps.backup')}
              description={t('apps.backupText')}
              end={<Switch label={t('apps.backup')} checked={backup} onChange={setBackup} />}
            />
          </div>
        </Disclosure>
      </div>
    </Sheet>
  )
}
