import type { App, Machine } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Checkbox, ConfirmDialog, Dialog, Segmented, Select, TextField } from '../../ui'
import { act, actConfirmed } from '../service'
import { useHosts, useMachine, useMachines, type MachineActions } from './machines'
import styles from './proxmox.module.css'

/** Letters, digits, dots and dashes, because it is also a name in the network. */
const goodName = /^[a-zA-Z\d]([a-zA-Z\d.-]{0,61}[a-zA-Z\d])?$/
const goodSnapshot = /^[a-zA-Z][\w-]{1,39}$/

export function useNameCheck() {
  const { t } = useTranslation()
  return (name: string, taken: readonly string[] = []) => {
    if (name === '') return undefined
    if (!goodName.test(name)) return t('machines.badName')
    return taken.includes(name) ? t('problems.detail.name') : undefined
  }
}

interface FormProps {
  app: App
  machine: Machine
  actions: MachineActions
}

function SnapshotForm({ app, machine, actions: { follow, answered } }: FormProps) {
  const { t } = useTranslation()
  const { id, name, kind, state } = machine
  const [label, setLabel] = useState('')
  const [text, setText] = useState('')
  const [memory, setMemory] = useState(false)
  // A device of the host cannot be written down with it.
  const { data } = useMachine(app, id)
  const hasDevice = data?.settings.some(({ key }) => key.startsWith('hostpci')) ?? false
  const isBad = label !== '' && !goodSnapshot.test(label)
  const run = () => {
    answered()
    void follow(
      t('machines.failed.snapshot', { name }),
      t('machines.done.snapshot', { name }),
      () => act(app, 'snapshot.make', { id, name: label, text, memory }),
    )
  }
  return (
    <Dialog
      open
      onClose={answered}
      title={t('machines.snapshotOf', { name })}
      description={t('machines.snapshotsText')}
      actions={
        <>
          <Button size="footer" onClick={answered}>
            {t('ui.cancel')}
          </Button>
          <Button size="footer" look="primary" disabled={!label || isBad} onClick={run}>
            {t('machines.takeSnapshot')}
          </Button>
        </>
      }
    >
      <form
        className={styles.fields}
        onSubmit={(event) => {
          event.preventDefault()
          if (label && !isBad) run()
        }}
      >
        <TextField
          label={t('machines.name')}
          error={isBad ? t('machines.badSnapshot') : undefined}
          placeholder={t('machines.snapshotExample')}
          autoComplete="off"
          value={label}
          onChange={(event) => {
            setLabel(event.target.value)
          }}
        />
        <TextField
          label={t('machines.snapshotText')}
          autoComplete="off"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
        />
        {/* Enter in one of two fields does nothing without it. */}
        <button type="submit" hidden />
        {kind === 'vm' && state === 'running' && (
          <Checkbox
            label={t('machines.withMemory')}
            hint={t(hasDevice ? 'machines.withMemoryNot' : 'machines.withMemoryText')}
            checked={memory && !hasDevice}
            disabled={hasDevice}
            onChange={setMemory}
          />
        )}
      </form>
    </Dialog>
  )
}

function CloneForm({ app, machine, actions: { follow, answered } }: FormProps) {
  const { t } = useTranslation()
  const check = useNameCheck()
  const { data } = useMachines(app)
  const hosts = useHosts(app)
  const { id, name, template, kind } = machine
  const [as, setAs] = useState(`${name}-copy`)
  const [way, setWay] = useState<'full' | 'linked'>('full')
  const [storage, setStorage] = useState('')
  const wrong = check(
    as,
    data?.machines.map((one) => one.name),
  )
  const needs = kind === 'vm' ? 'images' : 'rootdir'
  const storages = (hosts.data?.storages ?? []).filter(
    ({ node, content }) => node === machine.node && content.includes(needs),
  )
  const run = () => {
    answered()
    const input = { id, name: as, full: way === 'full', ...(storage && { storage }) }
    void follow(t('machines.failed.clone', { name }), t('machines.done.clone', { name: as }), () =>
      actConfirmed(app, { action: 'machine.clone', object: id }, input),
    )
  }
  return (
    <Dialog
      open
      onClose={answered}
      title={t('machines.copyOf', { name })}
      description={t('machines.copyText')}
      actions={
        <>
          <Button size="footer" onClick={answered}>
            {t('ui.cancel')}
          </Button>
          <Button size="footer" look="primary" disabled={!as || wrong !== undefined} onClick={run}>
            {t('machines.copyDo')}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        <TextField
          label={t('machines.name')}
          error={wrong}
          autoComplete="off"
          spellCheck={false}
          value={as}
          onChange={(event) => {
            setAs(event.target.value)
          }}
        />
        {/* Only a template keeps still, which the other way depends on. */}
        {template && (
          <Segmented
            label={t('machines.copyWay')}
            value={way}
            onChange={setWay}
            options={[
              { value: 'full', label: t('machines.copyFull') },
              { value: 'linked', label: t('machines.copyLinked') },
            ]}
          />
        )}
        {way === 'full' && storages.length > 1 && (
          <Select
            label={t('machines.storage')}
            value={storage}
            onChange={setStorage}
            options={[
              { value: '', label: t('machines.sameStorage') },
              ...storages.map((one) => ({ value: one.name, label: one.name })),
            ]}
          />
        )}
      </div>
    </Dialog>
  )
}

function MoveForm({ app, machine, actions: { follow, answered } }: FormProps) {
  const { t } = useTranslation()
  const { data } = useHosts(app)
  const { id, name, kind, state } = machine
  const others = (data?.nodes ?? []).filter((one) => one.online && one.name !== machine.node)
  const [chosen, setChosen] = useState('')
  const node = chosen || (others[0]?.name ?? '')
  const isAway = kind === 'container' && state === 'running'
  return (
    <ConfirmDialog
      open
      onClose={answered}
      title={t('machines.moveOf', { name })}
      description={
        others.length === 0
          ? t('machines.moveNowhere')
          : t(isAway ? 'machines.moveStops' : 'machines.moveText')
      }
      confirm={t('machines.moveDo')}
      blocked={!node}
      {...(machine.protected && { typed: { text: name, label: t('users.typeName', { name }) } })}
      onConfirm={() => {
        answered()
        void follow(
          t('machines.failed.move', { name }),
          t('machines.done.move', { name, node }),
          () =>
            actConfirmed(
              app,
              { action: 'machine.move', object: id, ...(machine.protected && { typed: name }) },
              { id, node },
            ),
        )
      }}
    >
      {others.length > 0 && (
        <Select
          label={t('machines.moveTo')}
          value={node}
          onChange={setChosen}
          options={others.map((one) => ({ value: one.name, label: one.name }))}
        />
      )}
    </ConfirmDialog>
  )
}

const forms = { snapshot: SnapshotForm, clone: CloneForm, move: MoveForm }

/** The questions and forms behind the menu of a machine. */
export function MachineQuestions({
  app,
  actions,
  onDeleted,
}: {
  app: App
  actions: MachineActions
  onDeleted?: () => void
}) {
  const { t } = useTranslation()
  const { asked, form, answered, run } = actions
  if (form) {
    const Form = forms[form.what]
    return <Form key={form.machine.id} app={app} machine={form.machine} actions={actions} />
  }
  if (!asked) return null
  const { machine, what } = asked
  const { name } = machine
  const isLast = what === 'machine.delete' || what === 'machine.template'
  const isTyped = isLast || machine.protected
  const text = machine.own
    ? t('machines.ownText', { name })
    : machine.protected
      ? t('machines.protectedText', { name })
      : t(`machines.askText.${what}`)
  return (
    <ConfirmDialog
      open
      onClose={answered}
      title={t(`machines.ask.${what}`, { name })}
      description={text}
      confirm={t(`machines.do.${what}`)}
      destructive={isTyped || what === 'machine.stop' || what === 'machine.reset'}
      {...(isTyped && { typed: { text: name, label: t('users.typeName', { name }) } })}
      onConfirm={() => {
        answered()
        void run(asked, isTyped ? name : undefined).then((worked) => {
          if (worked && what === 'machine.delete') onDeleted?.()
        })
      }}
    />
  )
}
