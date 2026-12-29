import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { pinId } from '../../app/sidebar/arrange'
import { Button, Checkbox, IconButton, Sheet, TextArea, TextField } from '../../ui'
import {
  linksIn,
  standardActions,
  useActions,
  type Bookmark,
  type WidgetSettings,
} from '../../widgets/contents'
import type { Placed } from './layout'
import styles from './home.module.css'

type Change = (settings: WidgetSettings) => void
interface FormProps {
  settings: WidgetSettings
  onChange: Change
}

/** Boxes to tick, in the order in which they are ticked. */
function Picks({
  options,
  chosen,
  onChange,
}: {
  options: readonly { id: string; title: string }[]
  chosen: readonly string[]
  onChange: (chosen: string[]) => void
}) {
  return options.map(({ id, title }) => (
    <Checkbox
      key={id}
      label={title}
      checked={chosen.includes(id)}
      onChange={(on) => {
        onChange(on ? [...chosen, id] : chosen.filter((one) => one !== id))
      }}
    />
  ))
}

const words = (value: WidgetSettings[string] | undefined): string[] | undefined =>
  Array.isArray(value) ? value.filter((one) => typeof one === 'string') : undefined

function FavouritesForm({ settings, onChange }: FormProps) {
  const { apps } = useApps()
  const options = apps.map(({ id, name }) => ({ id: pinId(id), title: name }))
  const chosen = words(settings.apps) ?? options.map(({ id }) => id)
  return (
    <Picks
      options={options}
      chosen={chosen}
      onChange={(next) => {
        onChange({ apps: next })
      }}
    />
  )
}

function ActionsForm({ settings, onChange }: FormProps) {
  const options = useActions()
  const heading = useId()
  const chosen = words(settings.entries) ?? [...standardActions]
  return [...new Set(options.map(({ group }) => group))].map((group, index) => (
    <section key={group} className={styles.picks} aria-labelledby={`${heading}${String(index)}`}>
      <h3 id={`${heading}${String(index)}`} className={styles.group}>
        {group}
      </h3>
      <Picks
        options={options.filter((one) => one.group === group)}
        chosen={chosen}
        onChange={(next) => {
          onChange({ entries: next })
        }}
      />
    </section>
  ))
}

function TitleField({ settings, onChange }: FormProps) {
  const { t } = useTranslation()
  return (
    <TextField
      label={t('home.widgetTitle')}
      maxLength={60}
      value={typeof settings.title === 'string' ? settings.title : ''}
      onChange={(event) => {
        onChange({ ...settings, title: event.target.value })
      }}
    />
  )
}

function NoteForm(props: FormProps) {
  const { t } = useTranslation()
  const { settings, onChange } = props
  return (
    <>
      <TitleField {...props} />
      <TextArea
        label={t('home.noteText')}
        rows={10}
        maxLength={5000}
        value={typeof settings.text === 'string' ? settings.text : ''}
        onChange={(event) => {
          onChange({ ...settings, text: event.target.value })
        }}
      />
    </>
  )
}

function BookmarksForm(props: FormProps & { wrong: boolean }) {
  const { t } = useTranslation()
  const { settings, onChange, wrong } = props
  const links = linksIn(settings)
  const put = (next: readonly Bookmark[]) => {
    onChange({ ...settings, links: [...next] })
  }
  const change = (at: number, part: Partial<Bookmark>) => {
    put(links.map((link, index) => (index === at ? { ...link, ...part } : link)))
  }
  return (
    <>
      <TitleField {...props} />
      {links.map(({ name, url }, index) => (
        <div key={index} className={styles.link} role="group" aria-label={name || t('home.link')}>
          <TextField
            label={t('home.linkName')}
            maxLength={100}
            value={name}
            onChange={(event) => {
              change(index, { name: event.target.value })
            }}
          />
          <TextField
            label={t('apps.address')}
            code
            placeholder="https://"
            value={url}
            error={wrong && url && !addressOf(url) ? t('home.linkWrong') : undefined}
            onChange={(event) => {
              change(index, { url: event.target.value })
            }}
          />
          <div className={styles.remove}>
            <IconButton
              icon="trash"
              label={t('home.removeLink', { name: name || t('home.link') })}
              onClick={() => {
                put(links.filter((_, at) => at !== index))
              }}
            />
          </div>
        </div>
      ))}
      <div>
        <Button
          icon="plus"
          onClick={() => {
            put([...links, { name: '', url: '' }])
          }}
        >
          {t('home.addLink')}
        </Button>
      </div>
    </>
  )
}

/** With `https://` in front if somebody leaves it out. Undefined if a browser may not open it. */
export function addressOf(typed: string): string | undefined {
  const text = typed.trim()
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`)
    return /^https?:$/.test(url.protocol) && url.hostname ? url.href : undefined
  } catch {
    return undefined
  }
}

const forms = { favourites: FavouritesForm, actions: ActionsForm, note: NoteForm } as const

/** What a widget shows. The kind decides about the fields. */
export function WidgetSheet({
  widget,
  title,
  onClose,
  onSave,
}: {
  widget: Placed
  title: string
  onClose: () => void
  onSave: (settings: WidgetSettings) => void
}) {
  const { t } = useTranslation()
  const [settings, setSettings] = useState<WidgetSettings>(widget.settings ?? {})
  const [wrong, setWrong] = useState(false)
  const { kind } = widget
  const save = () => {
    if (kind !== 'bookmarks') {
      onSave(settings)
      return
    }
    // Lines that nobody has filled in are not worth a word.
    const typed = linksIn(settings).filter(({ name, url }) => name.trim() || url.trim())
    const links = typed.flatMap(({ name, url }) => {
      const address = addressOf(url)
      return address ? [{ name: name.trim() || new URL(address).hostname, url: address }] : []
    })
    if (links.length < typed.length) setWrong(true)
    else onSave({ ...settings, links })
  }
  const Form = kind in forms ? forms[kind as keyof typeof forms] : undefined
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button size="footer" look="primary" onClick={save}>
            {t('home.saveWidget')}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        {kind === 'bookmarks' ? (
          <BookmarksForm settings={settings} onChange={setSettings} wrong={wrong} />
        ) : (
          Form && <Form settings={settings} onChange={setSettings} />
        )}
      </div>
    </Sheet>
  )
}
