import type {
  App,
  HostImage,
  HostNetwork,
  HostNode,
  HostsOverview,
  NewPlace,
} from '@let-there-be/shared'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { call } from '../../server/api'
import { useRead } from '../../services/service'
import { isAddress, isNetwork } from '../../services/wireguard/addresses'
import { Select, TextField } from '../../ui'

/** The hosts on which something could get a machine of its own. */
export const useHostApps = () =>
  useApps().apps.filter(
    ({ connector, actions }) => connector === 'proxmox' && actions.includes('machine.make'),
  )

export interface HostWays extends HostsOverview {
  networks: HostNetwork[]
}

/** Everything that a host has to offer a new machine. */
export function WithHost({
  host,
  children,
}: {
  host: App
  children: (from: HostWays) => ReactNode
}) {
  const overview = useRead<HostsOverview>(host, 'hosts')
  const images = useRead<{ images: HostImage[]; networks: HostNetwork[] }>(host, 'images')
  return (
    <Loaded from={overview}>
      {(hosts) => (
        <Loaded from={images}>{({ networks }) => children({ ...hosts, networks })}</Loaded>
      )}
    </Loaded>
  )
}

type Where = Pick<NewPlace, 'name' | 'node' | 'storage' | 'bridge' | 'address' | 'gateway'>
type Place =
  /** No host is on, or it has nowhere to put a machine. */
  | { isPossible: false }
  | {
      isPossible: true
      node: HostNode
      /** The questions that everybody is asked, and those that have an answer already. */
      name: ReactNode
      address: ReactNode
      more: ReactNode
      /** Once everything is right. */
      where: Where | undefined
    }

/** What a machine may be called, as Proxmox and the network take it. The server looks again. */
const machineName = /^[a-z\d]([a-z\d-]{0,61}[a-z\d])?$/i

/** Where a new machine goes and what it is called, filled in as far as it can be. */
export function usePlace({ nodes, storages, networks }: HostWays, proposal: string): Place {
  const { t } = useTranslation()
  const [name, setName] = useState(proposal)
  // The one with the most room first.
  const online = nodes.filter((one) => one.online).sort((one, two) => free(two) - free(one))
  const [chosenNode, setNode] = useState('')
  const [chosenStorage, setStorage] = useState('')
  const [chosenBridge, setBridge] = useState('')
  const [typed, setTyped] = useState<{ address?: string; gateway?: string }>({})
  const node = online.find(({ name }) => name === chosenNode) ?? online[0]
  const places = storages.filter(
    (one) => one.node === node?.name && one.available && one.content.includes('images'),
  )
  const storage = places.find(({ name }) => name === chosenStorage) ?? places[0]
  const bridges = networks.filter((one) => one.node === node?.name)
  const bridge = bridges.find(({ name }) => name === chosenBridge) ?? bridges[0]
  const gateway = typed.gateway ?? bridge?.gateway ?? ''
  const at = bridge?.address ?? undefined
  const [proposed, setProposed] = useState<{ of: string; address: string }>()
  useEffect(() => {
    if (!at || !isAddress(gateway)) return
    let gone = false
    call<{ address: string | null }>('POST', '/hosts/free-address', { network: at, gateway }).then(
      ({ address }) => {
        const length = at.split('/')[1] ?? '24'
        if (!gone && address) setProposed({ of: at, address: `${address}/${length}` })
      },
      // Then somebody types one.
      () => undefined,
    )
    return () => {
      gone = true
    }
  }, [at, gateway])
  if (!node || !storage || !bridge) return { isPossible: false }

  const address = typed.address ?? (proposed?.of === at ? proposed?.address : undefined) ?? ''
  const badAddress = address !== '' && !(isNetwork(address) && !address.includes(':'))
  const badGateway = gateway !== '' && !isAddress(gateway)
  const badName = name !== '' && !machineName.test(name)
  const isRight =
    name !== '' && !badName && address !== '' && !badAddress && gateway !== '' && !badGateway
  return {
    ...{ isPossible: true, node },
    where: isRight
      ? { name, node: node.name, storage: storage.name, bridge: bridge.name, address, gateway }
      : undefined,
    name: (
      <TextField
        label={t('place.name')}
        help={t('place.nameHelp')}
        error={badName ? t('place.badName') : undefined}
        autoComplete="off"
        spellCheck={false}
        value={name}
        onChange={(event) => {
          setName(event.target.value.trim())
        }}
      />
    ),
    address: (
      <TextField
        label={t('place.address')}
        help={t('place.addressHelp')}
        error={badAddress ? t('place.badAddress') : undefined}
        placeholder={proposed ? undefined : t('place.looking')}
        code
        autoComplete="off"
        value={address}
        onChange={(event) => {
          setTyped({ ...typed, address: event.target.value.trim() })
        }}
      />
    ),
    more: (
      <>
        <TextField
          label={t('place.gateway')}
          help={t('place.gatewayHelp')}
          error={badGateway ? t('vpn.notAnAddress', { text: gateway }) : undefined}
          code
          autoComplete="off"
          value={gateway}
          onChange={(event) => {
            setTyped({ ...typed, gateway: event.target.value.trim() })
          }}
        />
        {online.length > 1 && (
          <Select
            label={t('hosts.host')}
            value={node.name}
            onChange={setNode}
            options={online.map(({ name }) => ({ value: name, label: name }))}
          />
        )}
        <Select
          label={t('machines.storage')}
          value={storage.name}
          onChange={setStorage}
          options={places.map(({ name }) => ({ value: name, label: name }))}
        />
        <Select
          label={t('machines.bridge')}
          value={bridge.name}
          onChange={setBridge}
          options={bridges.map((one) => ({
            value: one.name,
            label: [one.name, one.address, one.text].filter(Boolean).join(', '),
          }))}
        />
      </>
    ),
  }
}

/** In bytes. */
export const free = ({ memory }: HostNode): number => memory.total - (memory.used ?? 0)
