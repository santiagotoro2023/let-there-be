import type { App, VpnOutside, VpnServer } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import {
  Button,
  Card,
  ConfirmDialog,
  NumberField,
  Row,
  Section,
  Status,
  TextArea,
  TextField,
  toast,
} from '../../ui'
import { act, actConfirmed, ask } from '../service'
import { isAddress, isHostName, isNetwork, partsOf } from './addresses'
import { mayChangeServer, useVpn } from './vpn'
import { Waiting } from '../Waiting'
import styles from './wireguard.module.css'

/** Under which name devices look for it, and what they send through it. */
function Advice({ app, server }: { app: App; server: VpnServer }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const {
    endpoint,
    dns,
    routes,
    networks,
    resolvers: [resolver],
  } = server
  const [draft, setDraft] = useState({ endpoint, dns: dns.join(', '), routes: routes.join('\n') })
  const [busy, setBusy] = useState(false)
  const name = draft.endpoint.trim()
  const wanted = { endpoint: name, dns: partsOf(draft.dns), routes: partsOf(draft.routes) }
  const badDns = wanted.dns.find((one) => !isAddress(one))
  const badRoute = wanted.routes.find((one) => !isNetwork(one))
  const badName = name !== '' && !isAddress(name) && !isHostName(name)
  const isChanged = JSON.stringify(wanted) !== JSON.stringify({ endpoint, dns, routes })
  const save = async () => {
    setBusy(true)
    const worked = await attempt(t('vpn.failed.server'), () =>
      act(app, 'server.advice', { digest: server.digest, ...wanted }),
    )
    if (worked) toast.done(t('vpn.saved'))
    setBusy(false)
  }
  return (
    <Section title={t('vpn.advice')} description={t('vpn.adviceText')}>
      <Card>
        <div className={`${styles.fields ?? ''} ${styles.padded ?? ''}`}>
          <TextField
            label={t('vpn.endpoint')}
            help={t('vpn.endpointHelp')}
            error={badName ? t('vpn.badName') : undefined}
            code
            autoComplete="off"
            value={draft.endpoint}
            onChange={(event) => {
              setDraft({ ...draft, endpoint: event.target.value })
            }}
          />
          <TextField
            label={t('vpn.dns')}
            help={resolver ? t('vpn.dnsHelp', { resolver }) : t('vpn.dnsHelpPlain')}
            error={badDns && t('vpn.notAnAddress', { text: badDns })}
            code
            autoComplete="off"
            value={draft.dns}
            onChange={(event) => {
              setDraft({ ...draft, dns: event.target.value })
            }}
          />
          <TextArea
            label={t('vpn.routes')}
            help={
              networks[0] ? t('vpn.routesHelp', { network: networks[0] }) : t('vpn.routesHelpPlain')
            }
            error={badRoute && t('vpn.notAnAddress', { text: badRoute })}
            code
            rows={2}
            value={draft.routes}
            onChange={(event) => {
              setDraft({ ...draft, routes: event.target.value })
            }}
          />
        </div>
      </Card>
      <div className={styles.save}>
        <Button
          look="primary"
          busy={busy}
          disabled={!isChanged || badName || Boolean(badDns ?? badRoute)}
          onClick={() => void save()}
        >
          {t('vpn.save')}
        </Button>
      </div>
    </Section>
  )
}

/** What cuts everybody off for a moment, or for good if it is wrong. */
function Network({ app, server }: { app: App; server: VpnServer }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { port, mtu, addresses, digest, machine, waiting } = server
  const [draft, setDraft] = useState({ port, mtu, addresses: addresses.join(', ') })
  const [asking, setAsking] = useState<'change' | 'key'>()
  const [busy, setBusy] = useState(false)
  const wanted = { port: draft.port, mtu: draft.mtu, addresses: partsOf(draft.addresses) }
  const bad = wanted.addresses.find((one) => !isNetwork(one))
  const badMtu = draft.mtu !== 0 && (draft.mtu < 1280 || draft.mtu > 9000)
  const isChanged = JSON.stringify(wanted) !== JSON.stringify({ port, mtu, addresses })
  const close = () => {
    setAsking(undefined)
    setBusy(false)
  }
  const answer = async () => {
    setBusy(true)
    await attempt(t('vpn.failed.server'), () =>
      asking === 'key'
        ? actConfirmed(app, { action: 'server.key', object: 'server', typed: machine }, {})
        : actConfirmed(app, { action: 'server.change', object: 'server' }, { digest, ...wanted }),
    )
    close()
  }
  return (
    <Section title={t('vpn.network')} description={t('vpn.networkText')}>
      <Card>
        <div className={`${styles.fields ?? ''} ${styles.padded ?? ''}`}>
          <NumberField
            label={t('vpn.port')}
            help={t('vpn.portHelp')}
            value={draft.port}
            min={1}
            max={65_535}
            format={{ useGrouping: false }}
            onChange={(next) => {
              setDraft({ ...draft, port: next ?? port })
            }}
          />
          <TextField
            label={t('vpn.serverAddress')}
            help={t('vpn.serverAddressHelp')}
            error={
              bad
                ? t('vpn.notAnAddress', { text: bad })
                : wanted.addresses.length === 0
                  ? t('vpn.needsAddress')
                  : undefined
            }
            code
            autoComplete="off"
            value={draft.addresses}
            onChange={(event) => {
              setDraft({ ...draft, addresses: event.target.value })
            }}
          />
          <NumberField
            label={t('vpn.mtu')}
            help={t('vpn.mtuHelp')}
            error={badMtu ? t('vpn.badMtu') : undefined}
            value={draft.mtu}
            min={0}
            max={9000}
            format={{ useGrouping: false }}
            onChange={(next) => {
              setDraft({ ...draft, mtu: next ?? 0 })
            }}
          />
        </div>
      </Card>
      <div className={styles.save}>
        <Button
          look="primary"
          disabled={
            !isChanged || badMtu || bad !== undefined || wanted.addresses.length === 0 || !!waiting
          }
          onClick={() => {
            setAsking('change')
          }}
        >
          {t('vpn.apply')}
        </Button>
      </div>
      <Card>
        <Row
          title={t('vpn.publicKey')}
          description={<span className={styles.key}>{server.publicKey}</span>}
          end={
            <Button
              size="small"
              disabled={!!waiting}
              onClick={() => {
                setAsking('key')
              }}
            >
              {t('vpn.newKey')}
            </Button>
          }
        />
      </Card>
      <ConfirmDialog
        open={asking === 'change'}
        onClose={close}
        title={t('vpn.changeAsk')}
        description={t('vpn.changeText')}
        confirm={t('vpn.apply')}
        busy={busy}
        onConfirm={() => void answer()}
      />
      <ConfirmDialog
        open={asking === 'key'}
        onClose={close}
        title={t('vpn.serverKeyAsk')}
        description={t('vpn.serverKeyText')}
        confirm={t('vpn.newKey')}
        typed={{ text: machine, label: t('users.typeName', { name: machine }) }}
        destructive
        busy={busy}
        onConfirm={() => void answer()}
      />
    </Section>
  )
}

/** Asks somebody outside, so only on a click. */
export function Reachable({ app, server }: { app: App; server: VpnServer }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<VpnOutside>()
  const look = async () => {
    setBusy(true)
    await attempt(t('vpn.outside.failed'), async () => {
      setFound(await ask<VpnOutside>(app, 'outside', {}))
    })
    setBusy(false)
  }
  const { endpoint, port, devices } = server
  const cameIn = devices.some(({ endpoint: from }) => from !== '' && !isPrivate(from))
  const result = !found
    ? undefined
    : found.isShared
      ? 'shared'
      : found.leadsTo === null
        ? 'nowhere'
        : found.leadsTo.includes(found.address)
          ? 'right'
          : 'elsewhere'
  return (
    <Section
      title={t('vpn.outside.title')}
      description={t('vpn.outside.text')}
      action={
        <Button size="small" busy={busy} onClick={() => void look()}>
          {t('vpn.outside.look')}
        </Button>
      }
    >
      <Card>
        <Row
          title={t('vpn.outside.came')}
          description={t(cameIn ? 'vpn.outside.cameYes' : 'vpn.outside.cameNo')}
          end={
            <Status
              tone={cameIn ? 'ok' : 'idle'}
              word={t(cameIn ? 'vpn.outside.yes' : 'vpn.outside.notYet')}
            />
          }
        />
        {found && result && (
          <Row
            title={t('vpn.outside.address', { address: found.address })}
            description={t(`vpn.outside.results.${result}`, {
              ...{ name: endpoint, address: found.address },
              other: found.leadsTo?.join(', ') ?? '',
            })}
            end={
              <Status
                tone={result === 'right' ? 'ok' : result === 'shared' ? 'bad' : 'warn'}
                word={t(`vpn.outside.words.${result}`)}
              />
            }
          />
        )}
        <Row
          title={t('vpn.outside.router')}
          description={t('vpn.outside.routerText', {
            port,
            address: new URL(app.address).hostname,
          })}
        />
      </Card>
    </Section>
  )
}

/** Whoever comes from such an address was at home, or in a network beside it. */
const isPrivate = (from: string) =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[f[cde])/i.test(from)

/** The server itself: how it is found, what it stands on, and whether it can be reached. */
export function ServerPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const vpn = useVpn(app)
  const mayChange = mayChangeServer(app)
  return (
    <Stage title={t('vpn.server')} description={t('vpn.serverText')} width="settings">
      <Loaded from={vpn}>
        {(server) => {
          const { waiting, isRunning, isForwarding, machine, digest, commands } = server
          return (
            <>
              <Waiting app={app} area="server" waiting={waiting} />
              <Card>
                <Row
                  title={machine}
                  description={
                    isForwarding ? new URL(app.address).hostname : t('vpn.notForwarding')
                  }
                  end={
                    <Status
                      tone={isRunning && isForwarding ? 'ok' : 'bad'}
                      word={t(isRunning ? 'vpn.running' : 'vpn.stopped')}
                      filled
                    />
                  }
                />
              </Card>
              {mayChange && (
                <>
                  <Reachable app={app} server={server} />
                  {/* Another file by now, so what was typed no longer fits. */}
                  <Advice key={`advice ${digest}`} app={app} server={server} />
                  <Network key={`network ${digest}`} app={app} server={server} />
                </>
              )}
              {commands.length > 0 && (
                <Section title={t('vpn.commands')} description={t('vpn.commandsText')}>
                  <Card>
                    {commands.map((one) => (
                      <Row key={one} title={one} />
                    ))}
                  </Card>
                </Section>
              )}
            </>
          )
        }}
      </Loaded>
    </Stage>
  )
}
