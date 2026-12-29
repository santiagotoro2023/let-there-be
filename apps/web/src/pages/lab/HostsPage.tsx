import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { durationIn, useLocale } from '../../i18n/format'
import { hosts, useGuests, type Host } from '../../sample/lab'
import { MachinesPanel } from '../../services/proxmox/MachinesPanel'
import {
  Button,
  Card,
  Icon,
  Meter,
  Section,
  Sheet,
  Spinner,
  Status,
  TextField,
  toast,
} from '../../ui'
import styles from './lab.module.css'

const line = 'curl -fsSL https://home.example.ch/add-host | bash -s -- SAMPLE'

/** One line for the Proxmox shell. The page waits until the host answers. */
export function AddHostSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [answered, setAnswered] = useState(false)
  useEffect(() => {
    // The prototype's host answers by itself after a while.
    const waiting = window.setTimeout(() => {
      setAnswered(true)
    }, 6000)
    return () => {
      window.clearTimeout(waiting)
    }
  }, [])
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('hosts.add')}
      description={t('hosts.addText')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            disabled={!answered}
            onClick={() => {
              onClose()
              toast.done(t('hosts.added', { name: 'pve3' }))
            }}
          >
            {t('hosts.add')}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        <TextField label={t('hosts.line')} help={t('hosts.lineHelp')} code readOnly value={line} />
        <Button
          icon="copy"
          onClick={() => {
            navigator.clipboard.writeText(line).then(
              () => {
                toast.done(t('hosts.lineCopied'))
              },
              () => {
                toast.failed(t('errors.notCopied'), t('errors.notCopiedText'))
              },
            )
          }}
        >
          {t('hosts.copyLine')}
        </Button>
        <p className={styles.waiting} role="status">
          {answered ? <Icon name="check" size={16} /> : <Spinner />}
          {answered ? t('hosts.answered', { name: 'pve3' }) : t('hosts.waiting')}
        </p>
      </div>
    </Sheet>
  )
}

function HostCard({ host }: { host: Host }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const guests = useGuests().filter((guest) => guest.host === host.id)
  const number = new Intl.NumberFormat(locale)
  const percent = new Intl.NumberFormat(locale, { style: 'percent' })
  const { processor, cores, memory, disk, temperature, version, uptime } = host
  return (
    <Section title={host.id} action={<Status tone="ok" word={t('state.running')} />}>
      <Card>
        <div className={styles.meters}>
          <Meter
            label={t('home.processor')}
            value={processor}
            max={100}
            amount={t('machines.ofCores', { used: percent.format(processor / 100), count: cores })}
          />
          <Meter
            label={t('home.memory')}
            value={memory.used}
            max={memory.total}
            amount={t('hosts.free', {
              free: number.format(memory.total - memory.used),
              total: number.format(memory.total),
              unit: 'GiB',
            })}
            note={t('machines.nearlyFull')}
          />
          <Meter
            label={t('apps.disk')}
            value={disk.used}
            max={disk.total}
            amount={t('hosts.free', {
              free: number.format(disk.total - disk.used),
              total: number.format(disk.total),
              unit: 'GB',
            })}
            note={t('machines.nearlyFull')}
          />
        </div>
        <dl className={styles.facts}>
          <div>
            <dt>{t('hosts.temperature')}</dt>
            <dd>{number.format(temperature)} °C</dd>
          </div>
          <div>
            <dt>{t('machines.uptime')}</dt>
            <dd>{durationIn(locale, uptime)}</dd>
          </div>
          <div>
            <dt>Proxmox</dt>
            <dd>{version}</dd>
          </div>
        </dl>
        <ul className={styles.guests} aria-label={t('hosts.runs', { name: host.id })}>
          {guests.map(({ id, name, state }) => (
            <li key={id}>
              <Link
                to="/a/$app/vm/$vm"
                params={{ app: 'proxmox', vm: id }}
                className={styles.guest}
              >
                {name}
                <Status
                  tone={state === 'running' ? 'ok' : 'idle'}
                  word={t(`machines.states.${state}`)}
                />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </Section>
  )
}

export function HostsPage() {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  return (
    <>
      <MachinesPanel />
      <Stage
        title={t('hosts.title')}
        description={t('hosts.text')}
        actions={
          <Button
            icon="plus"
            onClick={() => {
              setAdding(true)
            }}
          >
            {t('hosts.add')}
          </Button>
        }
      >
        {hosts.map((host) => (
          <HostCard key={host.id} host={host} />
        ))}
        {adding && (
          <AddHostSheet
            onClose={() => {
              setAdding(false)
            }}
          />
        )}
      </Stage>
    </>
  )
}
