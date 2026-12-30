import type { App, HostEntry, HostField, HostList } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import {
  Button,
  ConfirmDialog,
  Dialog,
  Disclosure,
  Sheet,
  TextField,
  toast,
  copyText,
} from '../../ui'
import { actTold } from '../service'
import { FieldInput } from './FieldInput'
import { wrongIn } from './fields'
import { useEntryWords } from './entryWords'
import {
  asSwitch,
  changesIn,
  isFound,
  isIdle,
  isMissed,
  isOlder,
  isRules,
  sortFields,
  startWith,
} from './lists'
import { useHosts } from './machines'
import { PickInput, ScheduleInput, UntilInput } from './PickInput'
import { FindInput } from './FindInput'
import { findFor, pickFor } from './picks'
import styles from './proxmox.module.css'
import { deedOf, entryOf, queryOf, type Which } from './which'

/** The other half of a new key. It is nowhere else, so nobody closes this by accident. */
function Told({ secret, onClose }: { secret: string; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('entries.told')}
      description={t('entries.toldText')}
      actions={
        <Button size="footer" look="primary" onClick={onClose}>
          {t('entries.toldDone')}
        </Button>
      }
    >
      <div className={styles.withButton}>
        <TextField label={t('entries.kinds.keys.one')} code readOnly value={secret} />
        <Button
          icon="copy"
          onClick={() => {
            copyText(secret).then(
              () => {
                toast.done(t('entries.copied'))
              },
              () => {
                toast.failed(t('ui.notCopied'), t('ui.notCopiedText'))
              },
            )
          }}
        >
          {t('entries.copy')}
        </Button>
      </div>
    </Dialog>
  )
}

/** Those whose name says it all. What the host adds would only be more to read. */
const plain = new Set([
  ...['comment', 'comments', 'description', 'type', 'enable', 'enabled', 'disable', 'password'],
  ...['all', 'storage', 'roleid', 'action', 'cidr', 'gateway', 'autostart', 'mode', 'privsep'],
  ...['name', 'id', 'expire', 'method', 'server', 'propagate', 'userid', 'email', 'raidlevel'],
])

/** "Storage: storage" would ask for what it is, not for its name. */
const selfNamed = ['storage', 'zone', 'vnet', 'controller', 'dns', 'ipam', 'realm', 'group']
/** Where we can say it shorter than the host does, in the language of whoever reads it. */
const helped = ['source', 'dest', 'proto', 'dport', 'sport', 'add_storage', 'compression'] as const

/** Makes one entry, or changes it. `only`: just this one setting. */
export function EntrySheet({
  app,
  which,
  list,
  entry,
  only,
  onClose,
}: {
  app: App
  which: Which
  list: HostList
  entry?: HostEntry & { digest: string | null }
  only?: HostField
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { kindName, fieldTitle, wordOf } = useEntryWords()
  const { kind } = which
  const nodes = useHosts(app).data?.nodes ?? []
  const hosts = nodes.map((one) => one.name)
  // What belongs to all of them is looked for by any one that is there.
  const seeker = which.node ?? nodes.find((one) => one.online)?.name
  const fields = only
    ? [only]
    : ((entry ? list.change : list.make) ?? []).filter(
        ({ name }) => name !== 'moveto' && (!isOlder(kind, name) || Boolean(entry?.values[name])),
      )
  const before = Object.fromEntries(
    Object.entries(entry?.values ?? {}).filter(([name]) =>
      fields.some((field) => field.name === name || (field.many && name.startsWith(field.name))),
    ),
  )
  const [values, setValues] = useState<Readonly<Record<string, string>>>(
    entry ? before : (startWith[kind] ?? {}),
  )
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState(false)
  const [secret, setSecret] = useState<string>()
  // Some settings can be there several times: `acmedomain0`, `acmedomain1`.
  const all = fields.map(asSwitch).flatMap((field) =>
    field.many
      ? [0, 1, 2, 3, 4].map((at) => ({
          ...field,
          name: `${field.name}${String(at)}`,
          many: false,
        }))
      : [field],
  )
  const now = { ...entry?.values, ...values }
  const { first, rest } = sortFields(
    kind,
    all.filter(({ name }) => only !== undefined || !isIdle(kind, name, now)),
    now,
    list.named,
  )
  const shown = [...first, ...rest]
  // What says nothing any more goes: for a new one it is not said, from an old one it is taken away.
  const given = Object.fromEntries(
    Object.entries(values).flatMap(([name, value]) => {
      if (shown.some((field) => field.name === name)) return [[name, value]]
      return name in before && isIdle(kind, name, now) ? [[name, '']] : []
    }),
  )
  const { set, unset } = changesIn(before, given)
  const isWrong = shown.some((field) => {
    const value = values[field.name] ?? ''
    return value === '' ? field.needed || isMissed(kind, field.name) : wrongIn(field, value)
  })
  const isSame = Object.keys(set).length + unset.length === 0
  const id = entry?.id ?? (list.named ? (values[list.named] ?? '') : '')
  const name = only ? fieldTitle(only) : id || kindName(kind)
  const save = async () => {
    setAsked(false)
    setBusy(true)
    const input = {
      // What is new has its name among what is set. The host's own lists want to hear it twice.
      ...(entry || which.machine === undefined ? entryOf(which, id) : queryOf(which)),
      set,
      ...(entry && { unset, ...(entry.digest && { digest: entry.digest }) }),
    }
    let told: string | undefined
    const worked = await attempt(
      t(entry ? 'entries.failed.change' : 'entries.failed.make', { name }),
      async () => {
        const deed = deedOf(which, entry ? 'change' : 'make', id)
        const typed = { ...(list.serious.make && !entry && { typed: id }) }
        told = await actTold(app, { ...deed, ...typed }, input)
      },
    )
    setBusy(false)
    if (!worked) return
    toast.done(t(entry ? 'entries.done.change' : 'entries.done.make', { name }))
    if (told) setSecret(told)
    else onClose()
  }
  const go = () => {
    if (isWrong || isSame || busy) return
    if (list.serious.make && !entry) setAsked(true)
    else void save()
  }
  const input = (field: HostField) => {
    const { name: key, parts, choices } = field
    const props = {
      label:
        key === 'type' && isRules(kind)
          ? t('entries.direction')
          : key === list.named && selfNamed.includes(key)
            ? t('entries.fields.name')
            : fieldTitle(field),
      value: values[key] ?? '',
      onChange: (next: string) => {
        setValues((old) => ({ ...old, [key]: next }))
      },
    }
    const own = helped.find((one) => one === key)
    const pick = pickFor(kind, key)
    if (pick && key !== list.named) {
      return <PickInput key={key} {...{ app, pick, ...props }} node={which.node} type={now.type} />
    }
    if (key === 'schedule') return <ScheduleInput key={key} {...props} />
    if (key === 'expire') return <UntilInput key={key} {...props} />
    const plainly = (
      <FieldInput
        key={key}
        field={{
          ...field,
          ...(own && { text: t(`entries.help.${own}`) }),
          // An example for a name helps nobody.
          ...(key === list.named && { form: undefined }),
          ...(choices && { choices: choices.filter((one) => entry ?? !isFound(kind, one)) }),
          // Which host is known here, inside of what is said for each host too.
          ...(parts && {
            parts: parts.map((part) =>
              part.name === 'node' ? { ...part, type: 'choice' as const, choices: hosts } : part,
            ),
          }),
        }}
        alone={only !== undefined || plain.has(key)}
        wordOf={(word) => wordOf(key, word)}
        {...props}
      />
    )
    const find = findFor(kind, now.type ?? '', key)
    // The host lets nobody change what a storage is made of, only make a new one.
    if (!find || entry || !seeker || !app.actions.includes('entry.make')) return plainly
    return (
      <FindInput key={key} {...{ app, find, values: now, ...props }} node={seeker}>
        {plainly}
      </FindInput>
    )
  }
  if (secret) return <Told secret={secret} onClose={onClose} />
  return (
    <Sheet
      open
      onClose={onClose}
      title={entry ? name : t('entries.new', { what: kindName(kind) })}
      {...(only?.text && { description: only.text })}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            busy={busy}
            disabled={isWrong || isSame}
            onClick={go}
          >
            {t(entry ? 'machines.save' : 'entries.make')}
          </Button>
        </>
      }
    >
      <form
        className={styles.fields}
        onSubmit={(event) => {
          event.preventDefault()
          go()
        }}
      >
        {first.map(input)}
        {rest.length > 0 &&
          (only ? (
            rest.map(input)
          ) : (
            <Disclosure label={t('machines.allOptions')}>
              <div className={styles.fields}>{rest.map(input)}</div>
            </Disclosure>
          ))}
        <button type="submit" hidden />
      </form>
      {asked && (
        <ConfirmDialog
          open
          destructive
          onClose={() => {
            setAsked(false)
          }}
          title={t('entries.askDisk', { name: id })}
          description={t('entries.askDiskText', { disk: values.device ?? values.devices ?? '' })}
          typed={{ text: id, label: t('users.typeName', { name: id }) }}
          confirm={t('entries.make')}
          onConfirm={() => void save()}
        />
      )}
    </Sheet>
  )
}
