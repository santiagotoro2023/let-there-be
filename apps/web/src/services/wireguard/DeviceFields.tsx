import type { VpnDeviceWish, VpnReach } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { Checkbox, Disclosure, NumberField, RadioGroup, TextArea, TextField } from '../../ui'
import { isNetwork, isPlace, partsOf, placesOf, shortPlace } from './addresses'
import styles from './wireguard.module.css'

export interface DeviceDraft {
  name: string
  person: string
  reach: VpnReach
  /** Chosen from the machines that are known. */
  machines: readonly string[]
  others: string
  addresses: string
  networks: string
  keepalive: number
}

export const emptyDraft: DeviceDraft = {
  ...{ name: '', person: '', reach: 'everything', machines: [], others: '' },
  ...{ addresses: '', networks: '', keepalive: 0 },
}

export const draftOf = (
  { name, person, reach, addresses, networks, keepalive }: VpnDeviceWish,
  known: readonly string[],
): DeviceDraft => {
  const places = reach.places.map(shortPlace)
  return {
    ...{ name, person, reach: reach.kind, keepalive },
    machines: places.filter((one) => known.includes(one)),
    others: places.filter((one) => !known.includes(one)).join('\n'),
    addresses: addresses.map(shortPlace).join(', '),
    networks: networks.join('\n'),
  }
}

export const deviceWish = (draft: DeviceDraft): Omit<VpnDeviceWish, 'on'> => ({
  ...{ name: draft.name.trim(), person: draft.person.trim(), keepalive: draft.keepalive },
  reach: {
    kind: draft.reach,
    places: draft.reach === 'chosen' ? [...draft.machines, ...partsOf(draft.others)] : [],
  },
  addresses: partsOf(draft.addresses),
  networks: partsOf(draft.networks),
})

/** What cannot be right, by the field it stands in. */
export const mistakesIn = (draft: DeviceDraft) => ({
  others: partsOf(draft.others).find((one) => !isPlace(one)),
  addresses: partsOf(draft.addresses).find((one) => !isPlace(one)),
  networks: partsOf(draft.networks).find((one) => !isNetwork(one)),
})
export const isWhole = (draft: DeviceDraft) =>
  draft.name.trim() !== '' && Object.values(mistakesIn(draft)).every((one) => one === undefined)

/** Everything about a device. What few people need is behind "All options". */
export function DeviceFields({
  draft,
  onChange,
}: {
  draft: DeviceDraft
  onChange: (next: Partial<DeviceDraft>) => void
}) {
  const { t } = useTranslation()
  const places = placesOf(useApps().apps)
  const wrong = mistakesIn(draft)
  const notAn = (text: string | undefined) =>
    text === undefined ? undefined : t('vpn.notAnAddress', { text })
  return (
    <div className={styles.fields}>
      <TextField
        label={t('vpn.name')}
        placeholder={t('vpn.nameExample')}
        maxLength={60}
        autoComplete="off"
        value={draft.name}
        onChange={(event) => {
          onChange({ name: event.target.value })
        }}
      />
      <TextField
        label={t('vpn.person')}
        help={t('vpn.personHelp')}
        maxLength={60}
        autoComplete="off"
        value={draft.person}
        onChange={(event) => {
          onChange({ person: event.target.value })
        }}
      />
      <RadioGroup
        label={t('vpn.reach')}
        value={draft.reach}
        onChange={(reach) => {
          onChange({ reach })
        }}
        options={(['everything', 'chosen', 'internet'] as const).map((value) => ({
          value,
          label: t(`vpn.reaches.${value}`),
          hint: t(`vpn.reachText.${value}`),
        }))}
      />
      {draft.reach === 'chosen' && (
        <div className={styles.places}>
          {places.map(({ address, names }) => (
            <Checkbox
              key={address}
              label={names.join(', ')}
              hint={address}
              checked={draft.machines.includes(address)}
              onChange={(on) => {
                const rest = draft.machines.filter((one) => one !== address)
                onChange({ machines: on ? [...rest, address] : rest })
              }}
            />
          ))}
          <TextArea
            label={t('vpn.others')}
            help={t('vpn.othersHelp')}
            error={notAn(wrong.others)}
            code
            rows={2}
            value={draft.others}
            onChange={(event) => {
              onChange({ others: event.target.value })
            }}
          />
        </div>
      )}
      <Disclosure label={t('vpn.more')}>
        <div className={styles.fields}>
          <TextField
            label={t('vpn.ownAddress')}
            help={t('vpn.ownAddressHelp')}
            error={notAn(wrong.addresses)}
            code
            autoComplete="off"
            value={draft.addresses}
            onChange={(event) => {
              onChange({ addresses: event.target.value })
            }}
          />
          <TextArea
            label={t('vpn.networks')}
            help={t('vpn.networksHelp')}
            error={notAn(wrong.networks)}
            code
            rows={2}
            value={draft.networks}
            onChange={(event) => {
              onChange({ networks: event.target.value })
            }}
          />
          <NumberField
            label={t('vpn.keepalive')}
            help={t('vpn.keepaliveHelp')}
            value={draft.keepalive}
            min={0}
            max={65_535}
            onChange={(keepalive) => {
              onChange({ keepalive: keepalive ?? 0 })
            }}
          />
        </div>
      </Disclosure>
    </div>
  )
}
