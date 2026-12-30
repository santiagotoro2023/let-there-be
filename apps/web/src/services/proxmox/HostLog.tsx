import type { App } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { LogView, Section, Segmented } from '../../ui'
import { useRead } from '../service'
import styles from './proxmox.module.css'

/** The end of a log of the host, with what has come since. */
export function HostLog({
  app,
  read,
  of,
  label,
  height = 320,
}: {
  app: App
  read: 'host-log' | 'firewall-log'
  of: Record<string, string>
  label: string
  height?: number
}) {
  const { t } = useTranslation()
  const from = useRead<{ lines: string[] }>(app, read, of, { every: 10 })
  return (
    <Loaded from={from}>
      {({ lines }) =>
        lines.length === 0 ? (
          <p className={styles.explain}>{t('guard.logEmpty')}</p>
        ) : (
          <LogView
            label={label}
            height={height}
            lines={lines.map((text, place) => ({ id: place, text }))}
          />
        )
      }
    </Loaded>
  )
}

const logs = ['system', 'firewall'] as const

/** What the host itself writes down. */
export function LogTab({ app, nodes }: { app: App; nodes: string[] }) {
  const { t } = useTranslation()
  const [of, setOf] = useState<(typeof logs)[number]>('system')
  const [chosen, setChosen] = useState('')
  const node = nodes.find((one) => one === chosen) ?? nodes[0]
  if (node === undefined) return <p className={styles.explain}>{t('hosts.offline')}</p>
  return (
    <Section
      title={t('hosts.tabs.log')}
      description={t('hosts.logText')}
      action={
        <>
          {nodes.length > 1 && (
            <Segmented
              label={t('hosts.host')}
              value={node}
              onChange={setChosen}
              options={nodes.map((value) => ({ value, label: value }))}
            />
          )}
          <Segmented
            label={t('hosts.tabs.log')}
            value={of}
            onChange={setOf}
            options={logs.map((value) => ({ value, label: t(`hosts.logs.${value}`) }))}
          />
        </>
      }
    >
      <HostLog
        key={`${node} ${of}`}
        {...{ app, read: 'host-log', of: { node, of }, label: t('hosts.tabs.log'), height: 560 }}
      />
    </Section>
  )
}
