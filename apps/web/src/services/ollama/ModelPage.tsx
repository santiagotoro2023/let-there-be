import type { App, LanguageModel, LanguageModelDetails } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { sizeIn, useLocale } from '../../i18n/format'
import {
  Button,
  Card,
  Disclosure,
  EmptyState,
  IconButton,
  Menu,
  Row,
  Section,
  Select,
  Status,
  TextArea,
  TextField,
  toast,
} from '../../ui'
import { act, finished, useRead } from '../service'
import { cannotEmpty, draftOf, isChanged, wishFor, type Draft } from './draft'
import { ModelQuestions, NameDialog } from './ModelDialogs'
import { useModelActions, useModels, useModelWords } from './models'
import styles from './ollama.module.css'
import { ParameterRows } from './ParameterRows'
import { canTry, TrySheet } from './TrySheet'

const roles = ['user', 'assistant', 'system'] as const

/** A conversation that the model believes it has had: shows it how to answer. */
function Examples({
  messages,
  onChange,
  disabled,
}: {
  messages: Draft['messages']
  onChange: (messages: Draft['messages']) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const change = (place: number, next: Partial<Draft['messages'][number]>) => {
    onChange(messages.map((one, at) => (at === place ? { ...one, ...next } : one)))
  }
  return (
    <Section title={t('models.examples')} description={t('models.examplesText')}>
      {messages.length > 0 && (
        <Card>
          <div className={styles.fields}>
            {messages.map(({ role, content }, place) => (
              <div key={place} className={styles.turn}>
                <Select
                  label={t('models.speaker', { place: place + 1 })}
                  value={role}
                  options={roles.map((value) => ({ value, label: t(`models.roles.${value}`) }))}
                  onChange={(next) => {
                    change(place, { role: next })
                  }}
                  disabled={disabled}
                />
                <IconButton
                  icon="trash"
                  label={t('models.removeExample', { place: place + 1 })}
                  disabled={disabled}
                  onClick={() => {
                    onChange(messages.filter((_, at) => at !== place))
                  }}
                />
                <TextArea
                  label={t('models.says', { place: place + 1 })}
                  rows={2}
                  value={content}
                  disabled={disabled}
                  onChange={(event) => {
                    change(place, { content: event.target.value })
                  }}
                />
              </div>
            ))}
          </div>
        </Card>
      )}
      {!disabled && (
        <div>
          <Button
            icon="plus"
            onClick={() => {
              const last = messages.at(-1)?.role
              onChange([...messages, { role: last === 'user' ? 'assistant' : 'user', content: '' }])
            }}
          >
            {t('models.addExample')}
          </Button>
        </div>
      )}
    </Section>
  )
}

function Form({
  app,
  model,
  details,
  origin,
  onOpen,
}: {
  app: App
  model: LanguageModel
  details: LanguageModelDetails
  /** What it was made from, if that is still here. Otherwise it is its own origin. */
  origin: LanguageModelDetails
  onOpen: (name?: string) => void
}) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { attempt } = useProblems()
  const { abilities, ready } = useModelWords()
  const actions = useModelActions(app)
  const [draft, setDraft] = useState(() => draftOf(details))
  const [naming, setNaming] = useState(false)
  const [trying, setTrying] = useState(false)
  const [saving, setSaving] = useState(false)
  const change = (next: Partial<Draft>) => {
    setDraft({ ...draft, ...next })
  }
  const { name, size, loaded, parameters, quantization, family, longestContext, remote } = model
  const mayChange = actions.can('create')
  const isOwn = details.base !== ''
  const dirty = isChanged(draft, details)
  const emptied = (['system', 'template'] as const).filter((field) =>
    cannotEmpty(field, draft, origin),
  )
  const cannotSave = emptied.length > 0

  const make = async (as: string, replace: boolean) => {
    const task = await act(app, 'model.create', { ...wishFor(draft, origin), name: as, replace })
    if (task) await finished(task)
  }
  const save = async () => {
    setSaving(true)
    const worked = await attempt(t('models.failed.save', { name }), () => make(name, true))
    if (worked) toast.done(t('models.saved', { name }))
    setSaving(false)
  }

  const graphics = loaded && loaded.memory > 0 ? loaded.graphics / loaded.memory : 0
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
  const text = (field: 'renderer' | 'parser' | 'requires') => (
    <TextField
      key={field}
      label={t(`models.${field}`)}
      help={t(`models.${field}Text`)}
      code
      autoComplete="off"
      spellCheck={false}
      value={draft[field]}
      disabled={!mayChange}
      onChange={(event) => {
        change({ [field]: event.target.value })
      }}
    />
  )
  return (
    <Stage
      title={name}
      description={
        isOwn
          ? t('models.madeFrom', { name: details.base })
          : t(mayChange ? 'models.original' : 'models.originalOnly')
      }
      actions={
        <>
          <Menu
            trigger={<IconButton icon="more-horizontal" label={t('ui.actionsFor', { name })} />}
            groups={actions.menuOf(model)}
          />
          {dirty && (
            <Button
              onClick={() => {
                setDraft(draftOf(details))
              }}
            >
              {t('models.discard')}
            </Button>
          )}
          {mayChange && dirty && (
            <Button
              look={isOwn ? 'secondary' : 'primary'}
              disabled={cannotSave}
              onClick={() => {
                setNaming(true)
              }}
            >
              {t('models.saveAs')}
            </Button>
          )}
          {mayChange && dirty && isOwn && (
            <Button look="primary" busy={saving} disabled={cannotSave} onClick={() => void save()}>
              {t('models.save')}
            </Button>
          )}
          {!dirty && canTry(app, model) && (
            <Button
              onClick={() => {
                setTrying(true)
              }}
            >
              {t('models.try.open')}
            </Button>
          )}
          {!dirty && actions.can('load') && !remote && !loaded && (
            <Button icon="play" onClick={() => void actions.load(name)}>
              {t('models.load')}
            </Button>
          )}
        </>
      }
    >
      <Card>
        <Row
          title={t('apps.state')}
          {...(loaded && {
            description: t('models.memory', {
              size: sizeIn(locale, loaded.memory),
              share: percent.format(graphics),
              tokens: new Intl.NumberFormat(locale).format(loaded.context),
            }),
          })}
          end={<Status tone={loaded ? 'ok' : 'idle'} word={ready(model)} />}
        />
        <Row title={t('models.can')} value={abilities(model.abilities)} />
        <Row
          title={t('ui.size')}
          value={[size > 0 && sizeIn(locale, size), quantization].filter(Boolean).join(', ')}
        />
        <Row
          title={t('models.parameters')}
          value={[parameters, family].filter(Boolean).join(', ') || t('ui.notMeasured')}
        />
        {longestContext !== null && (
          <Row
            title={t('models.longest')}
            description={t('models.longestText')}
            value={t('models.tokens', {
              number: new Intl.NumberFormat(locale).format(longestContext),
            })}
          />
        )}
      </Card>

      <Section title={t('models.behaviour')} description={t('models.behaviourText')}>
        <TextArea
          label={t('models.system')}
          help={t('models.systemText')}
          error={
            emptied.includes('system') ? t('models.notEmpty', { name: origin.name }) : undefined
          }
          rows={5}
          value={draft.system}
          disabled={!mayChange}
          onChange={(event) => {
            change({ system: event.target.value })
          }}
        />
        <Card>
          <ParameterRows
            part="common"
            value={draft.parameters}
            standard={origin.parameters}
            disabled={!mayChange}
            onChange={(next) => {
              change({ parameters: next })
            }}
          />
        </Card>
      </Section>

      <Disclosure label={t('ui.advanced')}>
        <div className={styles.fields}>
          <Card>
            <ParameterRows
              part="advanced"
              value={draft.parameters}
              standard={origin.parameters}
              disabled={!mayChange}
              onChange={(next) => {
                change({ parameters: next })
              }}
            />
          </Card>
          <Examples
            messages={draft.messages}
            disabled={!mayChange}
            onChange={(messages) => {
              change({ messages })
            }}
          />
          <TextArea
            label={t('models.template')}
            help={t('models.templateText')}
            error={
              emptied.includes('template') ? t('models.notEmpty', { name: origin.name }) : undefined
            }
            code
            rows={10}
            spellCheck={false}
            value={draft.template}
            disabled={!mayChange}
            onChange={(event) => {
              change({ template: event.target.value })
            }}
          />
          {(['renderer', 'parser', 'requires'] as const).map(text)}
          <TextArea
            label={t('models.licence')}
            help={t('models.licenceText')}
            rows={3}
            value={draft.licence}
            disabled={!mayChange}
            onChange={(event) => {
              change({ licence: event.target.value })
            }}
          />
        </div>
      </Disclosure>

      {details.licences.length > 0 && (
        <Disclosure label={t('models.licences')}>
          <pre className={styles.text} tabIndex={0}>
            {details.licences.join('\n\n')}
          </pre>
        </Disclosure>
      )}
      <Disclosure label={t('models.build')}>
        <Card>
          {Object.entries(details.build)
            .sort(([one], [two]) => one.localeCompare(two))
            .map(([key, value]) => (
              <Row key={key} title={key} value={String(value)} />
            ))}
        </Card>
      </Disclosure>

      <ModelQuestions
        app={app}
        actions={actions}
        onDeleted={() => {
          onOpen()
        }}
      />
      {trying && (
        <TrySheet
          app={app}
          model={model}
          onClose={() => {
            setTrying(false)
          }}
        />
      )}
      {naming && (
        <NameDialog
          title={t('models.saveAsTitle')}
          description={t('models.saveAsText', { name: origin.name })}
          confirm={t('models.save')}
          proposed=""
          onClose={() => {
            setNaming(false)
          }}
          save={async (as, replace) => {
            await make(as, replace)
            toast.done(t('models.saved', { name: as }))
            onOpen(as.split('/').at(-1)?.includes(':') ? as : `${as}:latest`)
          }}
        />
      )}
    </Stage>
  )
}

/** Its base gives the values that everything goes back to. */
function WithOrigin(props: Omit<Parameters<typeof Form>[0], 'origin'>) {
  const { app, details } = props
  const base = useRead<LanguageModelDetails>(app, 'model', { name: details.base })
  return <Loaded from={base}>{(origin) => <Form {...props} origin={origin} />}</Loaded>
}

export function ModelPage({
  app,
  name,
  onOpen,
}: {
  app: App
  name: string
  onOpen: (name?: string) => void
}) {
  const { t } = useTranslation()
  const models = useModels(app)
  const details = useRead<LanguageModelDetails>(app, 'model', { name })
  const model = models.data?.models.find((one) => one.name === name)
  if (models.data && !model) {
    return (
      <Stage title={name}>
        <EmptyState
          title={t('models.gone', { name })}
          text={t('models.goneText')}
          action={
            <Button
              onClick={() => {
                onOpen()
              }}
            >
              {t('models.all')}
            </Button>
          }
        />
      </Stage>
    )
  }
  if (!model || !details.data) {
    return (
      <Stage title={name}>
        {models.data ? (
          <Loaded from={details}>{() => null}</Loaded>
        ) : (
          <Loaded from={models}>{() => null}</Loaded>
        )}
      </Stage>
    )
  }
  const has = models.data?.models.some((one) => one.name === details.data.base)
  // Saved anew, it is another one: what was typed belongs to the version before.
  const props = { app, model, details: details.data, onOpen }
  const key = JSON.stringify(draftOf(details.data))
  return has ? (
    <WithOrigin key={key} {...props} />
  ) : (
    <Form key={key} {...props} origin={details.data} />
  )
}
