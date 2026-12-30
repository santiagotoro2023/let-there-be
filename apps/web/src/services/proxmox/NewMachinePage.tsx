import type { App, HostImage, HostNetwork, HostsOverview, NewMachine } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Stage } from '../../app/shell'
import {
  Button,
  Card,
  Checkbox,
  Disclosure,
  NumberField,
  Notice,
  Section,
  Segmented,
  Select,
  Switch,
  Row,
  TextArea,
  TextField,
} from '../../ui'
import { act, useRead } from '../service'
import { userFor } from './images'
import { ImageSheet, type ImageKind } from './ImageSheet'
import { useBusy, useHosts, useMachineActions, useMachines, useMachineWords } from './machines'
import { MachineQuestions, useNameCheck } from './MachineQuestions'
import styles from './proxmox.module.css'

const beginnings = ['disk', 'disc', 'template'] as const
/** What such a machine needs at least to be of use, in GiB. */
const sizes = {
  disk: { memory: 2, disk: 16 },
  disc: { memory: 4, disk: 32 },
  template: { memory: 0.5, disk: 8 },
} as const

const withLength = /^(?:\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}|[\da-f:]+:[\da-f:]*\/\d{1,3})$/i
const alone = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[\da-f:]+:[\da-f:]*)$/i
/** One key per line, as it stands in a `.pub` file. */
const areKeys = (text: string) =>
  text
    .split('\n')
    .filter((line) => line.trim())
    .every((line) => /^(ssh-|ecdsa-|sk-)[\w@.-]+ [\w+/=]+/.test(line.trim()))

function Form({
  app,
  hosts: { nodes, storages },
  images,
  networks,
  onDone,
}: {
  app: App
  hosts: HostsOverview
  images: HostImage[]
  networks: HostNetwork[]
  onDone: () => void
}) {
  const { t } = useTranslation()
  const check = useNameCheck()
  const actions = useMachineActions(app)
  const { size } = useMachineWords()
  const busy = useBusy(app)
  const { data } = useMachines(app)
  const online = nodes.filter((one) => one.online)
  const [name, setName] = useState('')
  const [chosenNode, setNode] = useState('')
  const [begin, setBegin] = useState<ImageKind>('disk')
  const [chosenImage, setImage] = useState('')
  const [chosenStorage, setStorage] = useState('')
  const [chosenBridge, setBridge] = useState('')
  const [cores, setCores] = useState<number | null>(2)
  const [memory, setMemory] = useState<number | null>(null)
  const [disk, setDisk] = useState<number | null>(null)
  const [vlan, setVlan] = useState<number | null>(null)
  const [fixed, setFixed] = useState(false)
  const [address, setAddress] = useState('')
  const [gateway, setGateway] = useState<string>()
  const [dns, setDns] = useState('')
  const [user, setUser] = useState<string>()
  const [keys, setKeys] = useState('')
  const [password, setPassword] = useState('')
  const [windows, setWindows] = useState(false)
  const [always, setAlways] = useState(true)
  const [start, setStart] = useState(true)
  const [fetching, setFetching] = useState(false)

  const node = online.find((one) => one.name === chosenNode) ?? online[0]
  if (!node) return <Notice title={t('machines.noHost')} text={t('machines.noHostText')} />
  const isContainer = begin === 'template'
  const mine = images.filter((one) => one.node === node.name && one.kind === begin)
  const image = mine.find(({ id }) => id === chosenImage) ?? mine[0]
  const needs = isContainer ? 'rootdir' : 'images'
  const places = storages.filter(
    (one) => one.node === node.name && one.available && one.content.includes(needs),
  )
  const storage = places.find((one) => one.name === chosenStorage) ?? places[0]
  const bridges = networks.filter((one) => one.node === node.name)
  const bridge = bridges.find((one) => one.name === chosenBridge) ?? bridges[0]
  const gate = gateway ?? bridge?.gateway ?? ''
  const signIn = user ?? userFor(image?.name ?? '')
  const gib = memory ?? sizes[begin].memory
  const space = disk ?? sizes[begin].disk

  const wrongName = check(
    name,
    data?.machines.map((one) => one.name),
  )
  const wrongAddress = fixed && address !== '' && !withLength.test(address)
  const wrongGate = fixed && gate !== '' && !alone.test(gate)
  const wrongDns = dns !== '' && !alone.test(dns)
  const wrongKeys = !areKeys(keys)
  const wrongPassword = password !== '' && password.length < 5
  const wrongUser = !/^[a-z_][a-z\d_-]{0,31}$/.test(signIn)
  // Nobody could get into a ready system without one of them.
  const noWayIn = begin !== 'disc' && keys.trim() === '' && password === ''
  const isWrong =
    [wrongName, storage ? undefined : 'storage', bridge ? undefined : 'bridge'].some(Boolean) ||
    [wrongAddress, wrongGate, wrongDns, wrongKeys, wrongPassword, noWayIn].some(Boolean) ||
    (begin === 'disk' && wrongUser) ||
    (fixed && address === '')
  const isReady = !isWrong && name !== '' && image !== undefined && cores !== null

  const make = () => {
    if (!isReady || !storage || !bridge) return
    const isDisc = begin === 'disc'
    const wish: NewMachine = {
      ...{ name, node: node.name, kind: isContainer ? 'container' : 'vm', cores },
      ...{ memory: Math.round(gib * 1024), disk: space, storage: storage.name, image: image.id },
      network: {
        ...{ bridge: bridge.name, vlan },
        address: fixed && !isDisc ? address : null,
        gateway: fixed && !isDisc && gate !== '' ? gate : null,
        dns: isDisc || dns === '' ? null : dns,
      },
      ...(begin === 'disk' && { user: signIn }),
      ...(!isDisc && keys.trim() && { keys }),
      ...(!isDisc && password && { password }),
      ...{ always, start },
      ...(isDisc && windows && { more: { ostype: 'win11' } }),
    }
    void actions.follow(
      t('machines.failed.make', { name }),
      t('machines.done.make', { name }),
      () => act(app, 'machine.make', wish),
    )
    onDone()
  }
  const fetched = [...busy].filter(
    ([, what]) => what === 'image.fetch' || what === 'template.fetch',
  )
  const free = storage && storage.disk.total - (storage.disk.used ?? 0)
  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        make()
      }}
    >
      <Section title={t('machines.beginWith')}>
        <Segmented
          label={t('machines.beginWith')}
          value={begin}
          onChange={(next) => {
            setBegin(next)
            setImage('')
          }}
          options={beginnings.map((value) => ({ value, label: t(`machines.beginnings.${value}`) }))}
        />
        <p className={styles.explain}>{t(`machines.beginningsText.${begin}`)}</p>
        <div className={styles.withButton}>
          {image ? (
            <Select
              label={t(`machines.imageOf.${begin}`)}
              value={image.id}
              onChange={setImage}
              options={mine.map(({ id, name: file }) => ({ value: id, label: file }))}
            />
          ) : (
            <p className={styles.explain}>
              {fetched.length > 0
                ? t('machines.fetching', { name: fetched[0]?.[0] })
                : t('machines.noImage')}
            </p>
          )}
          {actions.can('image.fetch') && (
            <Button
              icon="download"
              onClick={() => {
                setFetching(true)
              }}
            >
              {t(image ? 'machines.fetchMore' : 'machines.fetchFirst')}
            </Button>
          )}
        </div>
      </Section>

      <Section title={t('machines.machine')}>
        <TextField
          label={t('machines.name')}
          help={t('machines.nameText')}
          error={wrongName}
          autoComplete="off"
          spellCheck={false}
          value={name}
          onChange={(event) => {
            setName(event.target.value.trim())
          }}
        />
        {online.length > 1 && (
          <Select
            label={t('hosts.host')}
            value={node.name}
            onChange={setNode}
            options={online.map((one) => ({ value: one.name, label: one.name }))}
          />
        )}
        <div className={styles.trio}>
          <NumberField
            label={t('machines.coresLabel')}
            help={t('machines.coresText', { count: node.cores })}
            min={1}
            max={node.cores}
            value={cores}
            onChange={setCores}
          />
          <NumberField
            label={t('machines.memory')}
            help={t('machines.freeText', {
              size: size(Math.max(0, node.memory.total - (node.memory.used ?? 0))),
            })}
            unit="GiB"
            min={0.25}
            step={0.25}
            value={gib}
            onChange={setMemory}
          />
          <NumberField
            label={t('machines.disk')}
            {...(free !== undefined && { help: t('machines.freeText', { size: size(free) }) })}
            unit="GiB"
            min={1}
            value={space}
            onChange={setDisk}
          />
        </div>
        {places.length > 1 && storage && (
          <Select
            label={t('machines.storage')}
            value={storage.name}
            onChange={setStorage}
            options={places.map((one) => ({ value: one.name, label: one.name }))}
          />
        )}
        {!storage && <Notice title={t('machines.noStorage')} text={t('machines.noStorageText')} />}
        {begin === 'disc' && (
          <Checkbox
            label={t('machines.windows')}
            hint={t('machines.windowsText')}
            checked={windows}
            onChange={setWindows}
          />
        )}
      </Section>

      {begin !== 'disc' && (
        <Section title={t('machines.signIn')} description={t('machines.signInText')}>
          {begin === 'disk' && (
            <TextField
              label={t('machines.user')}
              error={wrongUser ? t('machines.badUser') : undefined}
              autoComplete="off"
              spellCheck={false}
              value={signIn}
              onChange={(event) => {
                setUser(event.target.value)
              }}
            />
          )}
          <TextArea
            label={t('machines.fields.sshkeys')}
            help={t('machines.keysText')}
            error={wrongKeys ? t('machines.badKeys') : undefined}
            code
            rows={3}
            spellCheck={false}
            value={keys}
            onChange={(event) => {
              setKeys(event.target.value)
            }}
          />
          <TextField
            label={t(isContainer ? 'machines.rootPassword' : 'machines.password')}
            help={t('machines.passwordText')}
            error={wrongPassword ? t('machines.badPassword') : undefined}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
            }}
          />
        </Section>
      )}

      <Section title={t('machines.network')}>
        {bridges.length > 1 && bridge && (
          <Select
            label={t('machines.bridge')}
            value={bridge.name}
            onChange={setBridge}
            options={bridges.map((one) => ({
              value: one.name,
              label: [one.name, one.address, one.text].filter(Boolean).join(', '),
            }))}
          />
        )}
        {!bridge && <Notice title={t('machines.noBridge')} text={t('machines.noBridgeText')} />}
        {begin !== 'disc' && (
          <Segmented
            label={t('machines.address')}
            value={fixed ? 'fixed' : 'given'}
            onChange={(next) => {
              setFixed(next === 'fixed')
            }}
            options={[
              { value: 'given', label: t('machines.addressGiven') },
              { value: 'fixed', label: t('machines.addressFixed') },
            ]}
          />
        )}
        {fixed && begin !== 'disc' && (
          <div className={styles.pair}>
            <TextField
              label={t('machines.address')}
              help={t('machines.addressText')}
              error={wrongAddress ? t('machines.badAddress') : undefined}
              placeholder={bridge?.address ?? undefined}
              autoComplete="off"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value.trim())
              }}
            />
            <TextField
              label={t('machines.gateway')}
              error={wrongGate ? t('machines.badGateway') : undefined}
              autoComplete="off"
              value={gate}
              onChange={(event) => {
                setGateway(event.target.value.trim())
              }}
            />
          </div>
        )}
        <Disclosure label={t('ui.advanced')}>
          <div className={styles.pair}>
            <NumberField
              label={t('machines.vlan')}
              help={t('machines.vlanText')}
              min={1}
              max={4094}
              value={vlan}
              onChange={setVlan}
            />
            {begin !== 'disc' && (
              <TextField
                label={t('machines.fields.nameserver')}
                help={t('machines.dnsText')}
                error={wrongDns ? t('machines.badGateway') : undefined}
                autoComplete="off"
                value={dns}
                onChange={(event) => {
                  setDns(event.target.value.trim())
                }}
              />
            )}
          </div>
        </Disclosure>
      </Section>

      <Card>
        <Row
          title={t('machines.fields.onboot')}
          description={t('machines.alwaysText')}
          end={<Switch label={t('machines.fields.onboot')} checked={always} onChange={setAlways} />}
        />
        <Row
          title={t('machines.startNow')}
          end={<Switch label={t('machines.startNow')} checked={start} onChange={setStart} />}
        />
      </Card>
      {noWayIn && name !== '' && <p className={styles.explain}>{t('machines.noWayIn')}</p>}
      <div>
        <Button type="submit" look="primary" disabled={!isReady}>
          {t('machines.make')}
        </Button>
      </div>
      {fetching && (
        <ImageSheet
          app={app}
          node={node.name}
          kind={begin}
          actions={actions}
          onClose={() => {
            setFetching(false)
          }}
        />
      )}
      <MachineQuestions app={app} actions={actions} />
    </form>
  )
}

export function NewMachinePage({ app, onDone }: { app: App; onDone: () => void }) {
  const { t } = useTranslation()
  const hosts = useHosts(app)
  const from = useRead<{ images: HostImage[]; networks: HostNetwork[] }>(app, 'images')
  return (
    <Stage title={t('machines.new')} width="settings">
      <Loaded from={hosts}>
        {(overview) => (
          <Loaded from={from}>
            {(rest) => <Form app={app} hosts={overview} {...rest} onDone={onDone} />}
          </Loaded>
        )}
      </Loaded>
    </Stage>
  )
}
