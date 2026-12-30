import type { App, VpnDevice, VpnHistory } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { sizeIn } from '../../i18n/format'
import {
  Button,
  Card,
  Chart,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Menu,
  Row,
  Section,
  Status,
  Switch,
  toast,
} from '../../ui'
import { act, actConfirmed, actTold, useRead } from '../service'
import { placesOf, shortPlace } from './addresses'
import { DeviceFields, deviceWish, draftOf, isWhole } from './DeviceFields'
import { DeviceFile } from './DeviceFile'
import { mayChangeDevices, useVpn, useVpnWords } from './vpn'
import styles from './wireguard.module.css'

function Traffic({ app, id }: { app: App; id: string }) {
  const { t } = useTranslation()
  const { locale } = useVpnWords()
  const history = useRead<VpnHistory>(app, 'history', { id }, { every: 60 })
  return (
    <Section title={t('vpn.traffic')} description={t('vpn.trafficText')}>
      <Loaded from={history}>
        {({ times, received, sent }) =>
          times.length < 2 ? (
            <p className={styles.explain}>{t('vpn.noTraffic')}</p>
          ) : (
            <Card>
              <div className={styles.chart}>
                <Chart
                  label={t('vpn.traffic')}
                  times={times}
                  series={[
                    { label: t('vpn.loaded'), values: sent },
                    { label: t('vpn.sent'), values: received },
                  ]}
                  format={(value) => t('machines.perSecond', { size: sizeIn(locale, value) })}
                />
              </div>
            </Card>
          )
        }
      </Loaded>
    </Section>
  )
}

function Settings({ app, device }: { app: App; device: VpnDevice }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const known = placesOf(useApps().apps).map(({ address }) => address)
  const [before, setBefore] = useState(() => draftOf(device, known))
  const [draft, setDraft] = useState(before)
  const [busy, setBusy] = useState(false)
  const isChanged = JSON.stringify(deviceWish(draft)) !== JSON.stringify(deviceWish(before))
  const save = async () => {
    setBusy(true)
    const worked = await attempt(t('vpn.failed.save', { name: device.name }), () =>
      act(app, 'device.change', { ...deviceWish(draft), id: device.id }),
    )
    if (worked) {
      setBefore(draft)
      toast.done(t('vpn.saved'))
    }
    setBusy(false)
  }
  return (
    <Section title={t('vpn.settings')}>
      <Card>
        <div className={styles.padded}>
          <DeviceFields
            draft={draft}
            onChange={(next) => {
              setDraft({ ...draft, ...next })
            }}
          />
        </div>
      </Card>
      <div className={styles.save}>
        <Button
          look="primary"
          busy={busy}
          disabled={!isChanged || !isWhole(draft)}
          onClick={() => void save()}
        >
          {t('vpn.save')}
        </Button>
      </div>
    </Section>
  )
}

function Device({ app, device, onLeave }: { app: App; device: VpnDevice; onLeave: () => void }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { state } = useVpnWords()
  const [asking, setAsking] = useState<'key' | 'off' | 'delete'>()
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState<string>()
  const { id, addresses, endpoint, on, isForeign, publicKey, reach } = device
  const name = device.name || (addresses[0] ?? '')
  const mayChange = mayChangeDevices(app) && !isForeign
  const close = () => {
    setAsking(undefined)
    setBusy(false)
  }
  const answer = async () => {
    setBusy(true)
    if (asking === 'key') {
      await attempt(t('vpn.failed.key', { name }), async () => {
        setFile(await actTold(app, { action: 'device.key', object: id }, { id }))
      })
    } else if (asking === 'off') {
      await attempt(t('vpn.failed.save', { name }), () =>
        actConfirmed(app, { action: 'device.off', object: id }, { id }),
      )
    } else {
      const worked = await attempt(t('vpn.failed.delete', { name }), () =>
        actConfirmed(app, { action: 'device.delete', object: id, typed: name }, { id }),
      )
      if (worked) {
        toast.done(t('vpn.deleted', { name }))
        onLeave()
      }
    }
    close()
  }
  return (
    <Stage
      title={name}
      actions={
        <>
          <Status {...state(device)} filled />
          {mayChange && (
            <Menu
              trigger={<IconButton icon="more-horizontal" label={t('ui.actionsFor', { name })} />}
              groups={[
                {
                  entries: [
                    {
                      ...{ label: t('vpn.newKey'), icon: 'key', leads: true },
                      onSelect: () => {
                        setAsking('key')
                      },
                    },
                  ],
                },
                {
                  entries: [
                    {
                      ...{ label: t('vpn.delete'), icon: 'trash', destructive: true, leads: true },
                      onSelect: () => {
                        setAsking('delete')
                      },
                    },
                  ],
                },
              ]}
            />
          )}
        </>
      }
    >
      <Section title={t('vpn.connection')}>
        <Card>
          {mayChange && (
            <Row
              title={t('vpn.mayConnect')}
              description={t('vpn.mayConnectText')}
              end={
                <Switch
                  label={t('vpn.mayConnect')}
                  checked={on}
                  onChange={(next) => {
                    if (!next) setAsking('off')
                    else {
                      void attempt(t('vpn.failed.save', { name }), () =>
                        act(app, 'device.on', { id }),
                      )
                    }
                  }}
                />
              }
            />
          )}
          <Row title={t('vpn.ownAddress')} value={addresses.map(shortPlace).join(', ')} />
          {endpoint && <Row title={t('vpn.from')} value={endpoint} />}
          {!mayChange && <Row title={t('vpn.reach')} value={t(`vpn.reaches.${reach.kind}`)} />}
          <Row
            title={t('vpn.publicKey')}
            description={<span className={styles.key}>{publicKey}</span>}
          />
        </Card>
        {isForeign && <p className={styles.explain}>{t('vpn.foreign')}</p>}
      </Section>
      <Traffic app={app} id={id} />
      {mayChange && <Settings app={app} device={device} />}
      <ConfirmDialog
        open={asking === 'key'}
        onClose={close}
        title={t('vpn.newKeyAsk', { name })}
        description={t('vpn.newKeyText')}
        confirm={t('vpn.newKey')}
        busy={busy}
        onConfirm={() => void answer()}
      />
      <ConfirmDialog
        open={asking === 'off'}
        onClose={close}
        title={t('vpn.offAsk', { name })}
        description={t('vpn.offText')}
        confirm={t('vpn.turnOff')}
        busy={busy}
        onConfirm={() => void answer()}
      />
      <ConfirmDialog
        open={asking === 'delete'}
        onClose={close}
        title={t('vpn.deleteAsk', { name })}
        description={t('vpn.deleteText')}
        confirm={t('vpn.delete')}
        typed={{ text: name, label: t('users.typeName', { name }) }}
        destructive
        busy={busy}
        onConfirm={() => void answer()}
      />
      {file && (
        <DeviceFile
          device={name}
          text={file}
          onClose={() => {
            setFile(undefined)
          }}
        />
      )}
    </Stage>
  )
}

export function DevicePage({ app, id, onLeave }: { app: App; id: string; onLeave: () => void }) {
  const { t } = useTranslation()
  const vpn = useVpn(app)
  const device = vpn.data?.devices.find((one) => one.id === id)
  if (vpn.data && !device) {
    return (
      <Stage title={app.name}>
        <EmptyState title={t('vpn.gone')} text={t('vpn.goneText')} />
      </Stage>
    )
  }
  if (!device) {
    return (
      <Stage title={app.name}>
        <Loaded from={vpn}>{() => null}</Loaded>
      </Stage>
    )
  }
  return <Device key={id} app={app} device={device} onLeave={onLeave} />
}
