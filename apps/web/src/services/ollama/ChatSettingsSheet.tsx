import type { App, ChatSettings, LanguageModelDetails } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Button, Card, Disclosure, Row, Select, Sheet, Switch, TextArea } from '../../ui'
import { useRead } from '../service'
import { inChat, ownOnes, schemaFrom, tidy } from './chatSettings'
import styles from './ollama.module.css'
import { ParameterRows } from './ParameterRows'

/** In minutes. Zero lets it go right after the answer. */
const stays = ['auto', '0', '30', '240', '-1'] as const
const formats = ['text', 'json', 'schema'] as const
type Format = (typeof formats)[number]

const formatOf = ({ format }: ChatSettings): Format =>
  format === undefined ? 'text' : format === 'json' ? 'json' : 'schema'

function Fields({
  draft,
  onChange,
  schema,
  onSchema,
  model,
}: {
  draft: ChatSettings
  onChange: (draft: ChatSettings) => void
  /** As it was typed, with its mistakes. Undefined if the answer needs none. */
  schema: string | undefined
  onSchema: (schema: string | undefined) => void
  model: LanguageModelDetails
}) {
  const { t } = useTranslation()
  const { system = '', minutes, truncate = true, shift = true } = draft
  const change = (next: Partial<ChatSettings>) => {
    onChange({ ...draft, ...next })
  }
  const rows = (part: 'common' | 'advanced') => (
    <ParameterRows
      part={part}
      value={inChat(draft.parameters, model.parameters)}
      standard={model.parameters}
      disabled={false}
      onChange={(next) => {
        change({ parameters: ownOnes(next, model.parameters) })
      }}
    />
  )
  const format = schema === undefined ? formatOf(draft) : 'schema'
  const stay = stays.find((one) => one === String(minutes)) ?? 'auto'
  return (
    <>
      <TextArea
        label={t('models.system')}
        help={t(model.system ? 'chat.systemInstead' : 'chat.systemText')}
        rows={4}
        value={system}
        onChange={(event) => {
          change({ system: event.target.value })
        }}
      />
      <Card>{rows('common')}</Card>
      <Disclosure label={t('ui.advanced')}>
        <div className={styles.fields}>
          <Card>
            <Row
              title={t('chat.format')}
              description={t('chat.formatText')}
              end={
                <Select
                  label={t('chat.format')}
                  hideLabel
                  value={format}
                  options={formats.map((value) => ({ value, label: t(`chat.formats.${value}`) }))}
                  onChange={(next) => {
                    onSchema(next === 'schema' ? '{ "type": "object" }' : undefined)
                    change({ format: next === 'json' ? 'json' : undefined })
                  }}
                />
              }
            />
            {schema !== undefined && (
              <div className={styles.fields}>
                <TextArea
                  label={t('chat.schema')}
                  error={schemaFrom(schema) ? undefined : t('chat.badSchema')}
                  code
                  rows={6}
                  spellCheck={false}
                  value={schema}
                  onChange={(event) => {
                    onSchema(event.target.value)
                  }}
                />
              </div>
            )}
            <Row
              title={t('models.keep')}
              description={t('chat.keepText')}
              end={
                <Select
                  label={t('models.keep')}
                  hideLabel
                  value={stay}
                  options={stays.map((value) => ({ value, label: t(`chat.stays.${value}`) }))}
                  onChange={(next) => {
                    change({ minutes: next === 'auto' ? undefined : Number(next) })
                  }}
                />
              }
            />
            <Row
              title={t('chat.truncate')}
              description={t('chat.truncateText')}
              end={
                <Switch
                  label={t('chat.truncate')}
                  checked={truncate}
                  onChange={(on) => {
                    change({ truncate: on ? undefined : false })
                  }}
                />
              }
            />
            <Row
              title={t('chat.shift')}
              description={t('chat.shiftText')}
              end={
                <Switch
                  label={t('chat.shift')}
                  checked={shift}
                  onChange={(on) => {
                    change({ shift: on ? undefined : false })
                  }}
                />
              }
            />
            {rows('advanced')}
          </Card>
        </div>
      </Disclosure>
    </>
  )
}

/** Everything a model can be told, for one chat. */
export function ChatSettingsSheet({
  app,
  model,
  settings,
  onClose,
  onSave,
}: {
  app: App
  model: string
  settings: ChatSettings
  onClose: () => void
  onSave: (settings: ChatSettings) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const details = useRead<LanguageModelDetails>(app, 'model', { name: model })
  const [draft, setDraft] = useState(settings)
  const [schema, setSchema] = useState(
    typeof settings.format === 'object' ? JSON.stringify(settings.format, null, 2) : undefined,
  )
  const [busy, setBusy] = useState(false)
  const format = schema === undefined ? draft.format : schemaFrom(schema)
  const isWrong = schema !== undefined && format === undefined
  const isUntouched = Object.keys(tidy({ ...draft, format })).length === 0
  const save = async () => {
    setBusy(true)
    const worked = await onSave(tidy({ ...draft, format }))
    setBusy(false)
    if (worked) onClose()
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('chat.settings')}
      description={t('chat.settingsText', { model })}
      actions={
        <>
          <Button
            size="footer"
            disabled={isUntouched}
            onClick={() => {
              // Whether it thinks is chosen beside the model, and stays.
              setDraft(settings.think === undefined ? {} : { think: settings.think })
              setSchema(undefined)
            }}
          >
            {t('chat.asModel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            busy={busy}
            disabled={isWrong}
            onClick={() => void save()}
          >
            {t('models.save')}
          </Button>
        </>
      }
    >
      <Loaded from={details}>
        {(found) => (
          <Fields
            draft={draft}
            onChange={setDraft}
            schema={schema}
            onSchema={setSchema}
            model={found}
          />
        )}
      </Loaded>
    </Sheet>
  )
}
