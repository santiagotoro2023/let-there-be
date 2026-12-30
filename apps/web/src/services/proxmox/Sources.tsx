import type { App, HostSource, HostSources } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Button, Card, Menu, Notice, Row, Section, Switch } from '../../ui'
import { act, useRead } from '../service'
import { useMachineActions } from './machines'

const tiers = { enterprise: 'paid', 'no-subscription': 'free', test: 'test' } as const

interface SourcesProps {
  app: App
  node: string
  mayChange: boolean
}

const useSources = ({ app, node }: SourcesProps) => {
  const { t } = useTranslation()
  const { follow } = useMachineActions(app)
  const [busy, setBusy] = useState(false)
  const change = async (action: string, input: object) => {
    setBusy(true)
    await follow(t('hosts.sources.failed'), t('hosts.sources.done'), () =>
      act(app, action, { node, ...input }),
    )
    setBusy(false)
  }
  return { from: useRead<HostSources>(app, 'sources', { node }), change, busy }
}

/** Without a subscription, a fresh Proxmox gets no updates and does not say so. */
export function NoUpdates(props: SourcesProps) {
  const { t } = useTranslation()
  const { from, change, busy } = useSources(props)
  if (!from.data?.stuck) return null
  return (
    <Notice
      title={t('hosts.sources.stuck')}
      text={t('hosts.sources.stuckText')}
      actions={
        props.mayChange && (
          <Button busy={busy} onClick={() => void change('source.free', {})}>
            {t('hosts.sources.free')}
          </Button>
        )
      }
    />
  )
}

/** Where the updates of a host come from. */
export function Sources(props: SourcesProps) {
  const { t } = useTranslation()
  const { mayChange } = props
  const { from, change, busy } = useSources(props)

  /** `no-subscription`, `ceph-tentacle-test`: what it holds, and for whom. */
  const nameOf = (handle: string) => {
    const [, version, tier = ''] = /^(?:ceph-([a-z]+)-)?(.+)$/.exec(handle) ?? []
    const what = version
      ? `Ceph ${version.slice(0, 1).toUpperCase()}${version.slice(1)}`
      : 'Proxmox'
    return tier in tiers
      ? t(`hosts.sources.tiers.${tiers[tier as keyof typeof tiers]}`, { what })
      : handle
  }
  const titleOf = ({ address, parts, origin }: HostSource) => {
    if (!address.includes('proxmox.com/')) return origin || address
    const [, ceph] = /\/ceph-([a-z]+)/.exec(address) ?? []
    return nameOf(`${ceph ? `ceph-${ceph}-` : ''}${parts.replace(/^pve-/, '')}`)
  }
  return (
    <Loaded from={from}>
      {({ sources, offers, problems, digest }) => (
        <Section
          title={t('hosts.sources.title')}
          action={
            mayChange &&
            offers.length > 0 && (
              <Menu
                trigger={<Button icon="plus">{t('hosts.sources.add')}</Button>}
                groups={[
                  {
                    entries: offers.map(({ handle }) => ({
                      label: nameOf(handle),
                      leads: true,
                      onSelect: () => void change('source.add', { handle, digest }),
                    })),
                  },
                ]}
              />
            )
          }
        >
          {problems.length > 0 && (
            <Notice title={t('hosts.sources.broken')} text={problems.join('\n')} />
          )}
          <Card>
            {sources.map((source) => (
              <Row
                key={`${source.path} ${String(source.index)}`}
                title={titleOf(source)}
                description={[`${source.address} ${source.suites}`, ...source.warnings].join('. ')}
                end={
                  <Switch
                    label={`${titleOf(source)}, ${source.suites}`}
                    checked={source.enabled}
                    disabled={!mayChange || busy}
                    onChange={(enabled) => {
                      const { path, index } = source
                      void change('source.switch', { path, index, enabled, digest })
                    }}
                  />
                }
              />
            ))}
          </Card>
        </Section>
      )}
    </Loaded>
  )
}
