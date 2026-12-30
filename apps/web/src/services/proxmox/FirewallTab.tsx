import type {
  App,
  HostList,
  MachineDetails,
  MachineGuard,
  MachineListKind,
} from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Button, Card, ConfirmDialog, Notice, Row, Section, Switch, toast } from '../../ui'
import { actConfirmed, useRead } from '../service'
import { EntrySheet } from './EntrySheet'
import { HostLog } from './HostLog'
import { Entries, MoreRights, Settings, type Ways } from './Lists'
import type { MachineActions } from './machines'
import styles from './proxmox.module.css'
import { mayIn, queryOf, readsOf, type Which } from './which'

interface Props {
  app: App
  machine: MachineDetails
  actions: MachineActions
}

/** Whether rules count at all. For that it has to be on in three places. */
function State({ app, machine: { id, name }, actions, guard }: Props & { guard: MachineGuard }) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const navigate = useNavigate()
  const [asked, setAsked] = useState<boolean>()
  const mayChange = actions.can('firewall.switch')
  const { everywhere, here, cards } = guard
  const open = cards.filter(({ guarded }) => !guarded).map(({ key }) => key)
  const turn = (on: boolean) => {
    setAsked(undefined)
    void attempt(t('guard.failed', { name }), async () => {
      await actConfirmed(app, { action: 'firewall.switch', object: id }, { id, on })
      toast.done(t(on ? 'guard.done.on' : 'guard.done.off', { name }))
    })
  }
  return (
    <Section title={t('guard.title')}>
      {here && everywhere === false && (
        <Notice
          title={t('guard.offEverywhere')}
          text={t('guard.offEverywhereText')}
          actions={
            actions.can('entry.change') && (
              <Button
                size="small"
                onClick={() =>
                  void navigate({
                    to: '/a/$app/$',
                    params: { app: app.id, _splat: 'admin/firewall' },
                  })
                }
              >
                {t('guard.openEverywhere')}
              </Button>
            )
          }
        />
      )}
      {here && open.length > 0 && (
        <Notice
          title={t('guard.openCards', { count: open.length, cards: open.join(', ') })}
          text={t('guard.openCardsText')}
          actions={
            mayChange && (
              <Button
                size="small"
                onClick={() => {
                  setAsked(true)
                }}
              >
                {t('guard.closeCards')}
              </Button>
            )
          }
        />
      )}
      <Card>
        <Row
          title={t('guard.switch')}
          description={t(here ? 'guard.isOn' : 'guard.isOff')}
          end={
            <Switch
              label={t('guard.switch')}
              checked={here}
              disabled={!mayChange}
              onChange={setAsked}
            />
          }
        />
      </Card>
      {asked !== undefined && (
        <ConfirmDialog
          open
          onClose={() => {
            setAsked(undefined)
          }}
          title={t(asked ? 'guard.askOn' : 'guard.askOff', { name })}
          description={t(asked ? 'guard.askOnText' : 'guard.askOffText')}
          confirm={t(asked ? 'guard.on' : 'guard.off')}
          onConfirm={() => {
            turn(asked)
          }}
        />
      )}
    </Section>
  )
}

const withoutSwitch = (list: HostList): HostList => ({
  ...list,
  change: list.change?.filter(({ name }) => name !== 'enable') ?? null,
  entries: list.entries.map((entry) => ({
    ...entry,
    values: Object.fromEntries(Object.entries(entry.values).filter(([name]) => name !== 'enable')),
  })),
})

/** One of the lists, in the place where it stands. What is open in it stays inside this page. */
function Part({
  app,
  machine,
  actions,
  kind,
  set,
  onLeave,
  onOpen,
}: Props & {
  kind: MachineListKind
  /** The set whose addresses these are. */
  set?: string
  onLeave?: () => void
  onOpen?: (set: string) => void
}) {
  const { t } = useTranslation()
  const [opened, setOpened] = useState<string>()
  const [making, setMaking] = useState(false)
  const which: Which = { kind, machine: machine.id, in: set }
  const from = useRead<HostList>(app, readsOf(which).list, queryOf(which), { every: 30 })
  const mayMake = actions.can(mayIn(which, 'make')) && from.data?.lacks === null
  const ways: Ways = {
    // `machine-addresses/friends` opens a set, `machine-rules/2` an entry of this list.
    go: ([first, ...rest]) => {
      if (first !== kind) onOpen?.(rest[0] ?? '')
      else setOpened(rest.slice(set === undefined ? 0 : 1)[0])
    },
    link: (path) => (
      <button
        type="button"
        onClick={() => {
          ways.go(path)
        }}
      />
    ),
  }
  return (
    <Section
      title={set ?? t(`entries.kinds.${kind}.title`)}
      description={t(`entries.kinds.${kind}.text`)}
      action={
        <>
          {onLeave && (
            <Button icon="arrow-left" onClick={onLeave}>
              {t('entries.kinds.machine-sets.title')}
            </Button>
          )}
          {mayMake && kind !== 'machine-firewall' && (
            <Button
              icon="plus"
              onClick={() => {
                setMaking(true)
              }}
            >
              {t(`guard.add.${kind}`)}
            </Button>
          )}
        </>
      }
    >
      <Loaded from={from}>
        {(list) => (
          <>
            {kind === 'machine-firewall' && list.lacks !== null && (
              <MoreRights right={list.lacks} />
            )}
            {kind === 'machine-firewall' ? (
              <Settings
                app={app}
                which={which}
                // Whether it is on has its own switch above.
                list={withoutSwitch(list)}
                mayChange={actions.can(mayIn(which, 'change')) && list.lacks === null}
              />
            ) : (
              list.entries.length > 0 && (
                <Entries app={app} which={which} list={list} opened={opened} ways={ways} />
              )
            )}
            {kind !== 'machine-firewall' && list.entries.length === 0 && (
              <p className={styles.explain}>{t('guard.none')}</p>
            )}
            {making && (
              <EntrySheet
                app={app}
                which={which}
                list={list}
                onClose={() => {
                  setMaking(false)
                }}
              />
            )}
          </>
        )}
      </Loaded>
    </Section>
  )
}

/** Who gets in and out of one machine. */
export function FirewallTab(props: Props) {
  const { app, machine } = props
  const { t } = useTranslation()
  const [set, setSet] = useState<string>()
  const guard = useRead<MachineGuard>(app, 'guard', { id: machine.id }, { every: 30 })
  return (
    <>
      <Loaded from={guard}>{(found) => <State {...props} guard={found} />}</Loaded>
      <Part {...props} kind="machine-rules" />
      {set === undefined ? (
        <Part {...props} kind="machine-sets" onOpen={setSet} />
      ) : (
        <Part
          {...props}
          key={set}
          kind="machine-addresses"
          set={set}
          onLeave={() => {
            setSet(undefined)
          }}
        />
      )}
      <Part {...props} kind="machine-aliases" />
      <Part {...props} kind="machine-firewall" />
      <Section title={t('guard.log')} description={t('guard.logText')}>
        <HostLog app={app} read="firewall-log" of={{ id: machine.id }} label={t('guard.log')} />
      </Section>
    </>
  )
}
