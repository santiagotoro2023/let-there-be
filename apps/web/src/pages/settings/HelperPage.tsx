import type {
  App,
  Chat,
  HelperSettings,
  HelperTry,
  HelperView,
  LanguageModel,
  LanguageModelDetails,
} from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { useProblems } from '../../app/problems'
import { Stage } from '../../app/shell'
import { agoIn, minutesSince, sizeIn, useLocale } from '../../i18n/format'
import { call } from '../../server/api'
import { askAgain, useRoles, useServer } from '../../server/queries'
import { useChat, useWriting } from '../../services/chat/chats'
import { Conversation } from '../../services/chat/Conversation'
import { DownloadSheet } from '../../services/ollama/DownloadSheet'
import { useModels, useModelWords, useThinkWords } from '../../services/ollama/models'
import { useRead } from '../../services/service'
import {
  Button,
  Card,
  Checkbox,
  cx,
  Disclosure,
  EmptyState,
  NumberField,
  RadioGroup,
  Row,
  Section,
  Select,
  Status,
  TextArea,
  toast,
} from '../../ui'
import { useNames } from './people'
import styles from './settings.module.css'

/** Stands for "no helper". No model can be called that. */
const none = ' '

const canHelp = ({ abilities }: LanguageModel) => abilities.includes('tools')

/** Which model helps beside every page, and whom (docs/HELPER.md). */
export function HelperPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { apps } = useApps()
  const able = apps.filter(({ actions }) => actions.includes('talk'))
  const view = useServer<HelperView>('/helper')
  return (
    <Stage width="choices" title={t('settings.pages.helper')} description={t('helper.about')}>
      {able.length === 0 ? (
        <EmptyState
          title={t('helper.noApp')}
          text={t('helper.noAppText')}
          action={
            <Button
              look="primary"
              onClick={() => void navigate({ to: '/add/$id', params: { id: 'ollama' } })}
            >
              {t('helper.connect')}
            </Button>
          }
        />
      ) : (
        <Loaded from={view}>{(data) => <Helper able={able} {...data} />}</Loaded>
      )}
    </Stage>
  )
}

function Helper({ able, settings, tried }: { able: readonly App[] } & HelperView) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  /** Another one counts only with one of its models. */
  const [other, setOther] = useState<string>()
  const wanted = other ?? settings.app
  const app = able.find(({ id }) => id === wanted) ?? able[0]
  const change = (next: Partial<HelperSettings>) =>
    attempt(t('helper.notSaved'), async () => {
      await call('PATCH', '/helper', { ...settings, ...next })
      await askAgain('/helper')
    })
  if (!app) return null
  const isOn = settings.app !== null && settings.model !== null
  return (
    <>
      <Section title={t('helper.which')} description={t('helper.whichText')}>
        <Card>
          <Row
            title={t('helper.runsIn')}
            {...(able.length === 1
              ? { value: app.name }
              : {
                  end: (
                    <Select
                      hideLabel
                      label={t('helper.runsIn')}
                      value={app.id}
                      onChange={setOther}
                      options={able.map(({ id, name }) => ({ value: id, label: name }))}
                    />
                  ),
                })}
          />
          <Models
            key={app.id}
            app={app}
            chosen={settings.app === app.id ? settings.model : null}
            isOn={isOn}
            onChoose={(model) =>
              // Another model may think in other ways.
              void change({ app: model === null ? null : app.id, model, think: null })
            }
          />
        </Card>
      </Section>
      {settings.app !== null && settings.model !== null && (
        <Trial
          key={`${settings.app} ${settings.model}`}
          app={settings.app}
          model={settings.model}
          context={settings.context}
          think={settings.think}
          tried={tried}
        />
      )}
      <Audience settings={settings} change={change} />
      <Disclosure label={t('helper.advanced')}>
        <Advanced app={app} settings={settings} change={change} />
      </Disclosure>
    </>
  )
}

function Models({
  app,
  chosen,
  isOn,
  onChoose,
}: {
  app: App
  chosen: string | null
  isOn: boolean
  onChoose: (model: string | null) => void
}) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { ready } = useModelWords()
  const models = useModels(app)
  const [downloading, setDownloading] = useState(false)
  const mayDownload = app.actions.includes('model.download')
  const about = (model: LanguageModel) =>
    model.remote
      ? t('helper.away', { where: model.remote })
      : `${ready(model)}, ${sizeIn(locale, model.size)}`
  return (
    <Loaded from={models}>
      {({ models: all }) => {
        const good = all.filter(canHelp)
        const others = all.filter((model) => !canHelp(model))
        const isLost = chosen !== null && good.every(({ name }) => name !== chosen)
        return (
          <div className={cx(styles.fields, styles.form)}>
            {good.length > 0 || isLost ? (
              <RadioGroup
                label={t('helper.model')}
                value={chosen ?? (isOn ? '' : none)}
                onChange={(model) => {
                  onChoose(model === none ? null : model)
                }}
                options={[
                  { value: none, label: t('helper.off'), hint: t('helper.offText') },
                  ...(isLost
                    ? [{ value: chosen, label: chosen, hint: t('helper.modelGone') }]
                    : []),
                  ...good.map((model) => ({
                    ...{ value: model.name, label: model.name, hint: about(model) },
                  })),
                ]}
              />
            ) : (
              <p className={styles.more}>
                {t(all.length === 0 ? 'helper.noModel' : 'helper.noneAble')}
              </p>
            )}
            {others.length > 0 && (
              <p className={styles.more}>
                {t('helper.cannot', {
                  names: new Intl.ListFormat(locale).format(others.map(({ name }) => name)),
                })}
              </p>
            )}
            {mayDownload && (
              <div>
                <Button
                  size="small"
                  {...(good.length === 0 && { look: 'primary' as const })}
                  onClick={() => {
                    setDownloading(true)
                  }}
                >
                  {t('models.download')}
                </Button>
              </div>
            )}
            {downloading && (
              <DownloadSheet
                app={app}
                onClose={() => {
                  setDownloading(false)
                }}
              />
            )}
          </div>
        )
      }}
    </Loaded>
  )
}

/** One real question that cannot be answered without a tool. */
function Trial({ tried, ...question }: Omit<HelperTry, 'text'> & Pick<HelperView, 'tried'>) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { attempt } = useProblems()
  const [id, setId] = useState<string>()
  const [busy, setBusy] = useState(false)
  const chat = useChat(id ?? '', { off: !id }).data
  const known = tried?.app === question.app && tried.model === question.model ? tried : undefined
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const begin = async () => {
    setBusy(true)
    await attempt(t('helper.notTried'), async () => {
      const text = t('helper.trial.question')
      setId((await call<{ id: string }>('POST', '/helper/trials', { ...question, text })).id)
    })
    setBusy(false)
  }
  return (
    <Section title={t('helper.trial.title')} description={t('helper.trial.text')}>
      <Card>
        <Row
          title={
            known
              ? t(known.worked ? 'helper.trial.good' : 'helper.trial.bad')
              : t('helper.trial.never')
          }
          {...(known && {
            description: t('helper.trial.took', {
              seconds: number.format(known.ms / 1000),
              when: agoIn(locale, minutesSince(known.at)),
            }),
          })}
          end={
            <>
              {known && (
                <Status
                  tone={known.worked ? 'ok' : 'bad'}
                  word={t(known.worked ? 'helper.trial.works' : 'helper.trial.fails')}
                />
              )}
              <Button
                size="small"
                busy={busy || chat?.isWriting === true}
                onClick={() => void begin()}
              >
                {t('helper.trial.do')}
              </Button>
            </>
          }
        />
        {chat && <TrialTalk key={chat.id} chat={chat} />}
      </Card>
    </Section>
  )
}

function TrialTalk({ chat }: { chat: Chat }) {
  const writing = useWriting(chat)
  return <Conversation chat={chat} messages={chat.messages} writing={writing} narrow />
}

interface PartProps {
  settings: HelperSettings
  change: (next: Partial<HelperSettings>) => Promise<boolean>
}

function Audience({ settings, change }: PartProps) {
  const { t } = useTranslation()
  const { roleName } = useNames()
  const { everyone, roleIds, groupIds } = settings
  const { roles = [], groups = [] } = useRoles().data ?? {}
  const toggled = (all: readonly string[], id: string, on: boolean) =>
    on ? [...all, id] : all.filter((one) => one !== id)
  return (
    <Section title={t('helper.who')} description={t('helper.whoText')}>
      <Card>
        <div className={cx(styles.fields, styles.form)}>
          <RadioGroup
            hideLabel
            label={t('helper.who')}
            value={everyone ? 'everyone' : 'some'}
            onChange={(next) => void change({ everyone: next === 'everyone' })}
            options={[
              { value: 'everyone', label: t('helper.everyone') },
              { value: 'some', label: t('helper.some'), hint: t('helper.someText') },
            ]}
          />
          {!everyone && (
            <div className={styles.fields} role="group" aria-label={t('helper.some')}>
              {roles
                .filter(({ base }) => base !== 'owner')
                .map((role) => (
                  <Checkbox
                    key={role.id}
                    label={roleName(role)}
                    checked={roleIds.includes(role.id)}
                    onChange={(on) => void change({ roleIds: toggled(roleIds, role.id, on) })}
                  />
                ))}
              {groups.map(({ id, name }) => (
                <Checkbox
                  key={id}
                  label={t('helper.group', { name })}
                  checked={groupIds.includes(id)}
                  onChange={(on) => void change({ groupIds: toggled(groupIds, id, on) })}
                />
              ))}
            </div>
          )}
        </div>
      </Card>
    </Section>
  )
}

function Advanced({ app, settings, change }: PartProps & { app: App }) {
  const { t } = useTranslation()
  const wordOf = useThinkWords()
  const { model } = settings
  const isHere = settings.app === app.id && model !== null
  const details = useRead<LanguageModelDetails>(
    app,
    'model',
    { name: model ?? '' },
    { off: !isHere },
  )
  /** What this model understands. One that has gone keeps what was chosen for it. */
  const ways = [null, ...(details.data?.thinking?.values ?? [])]
  const [instructions, setInstructions] = useState(settings.instructions)
  const [context, setContext] = useState<number | null>(settings.context)
  const isChanged = instructions !== settings.instructions || context !== settings.context
  return (
    <Card>
      <form
        className={cx(styles.fields, styles.form)}
        onSubmit={(event) => {
          event.preventDefault()
          if (context === null) return
          void change({ instructions, context }).then((worked) => {
            if (worked) toast.done(t('helper.saved'))
          })
        }}
      >
        {ways.length > 2 && (
          <Select
            label={t('chat.thinkFirst')}
            help={t('helper.thinkText')}
            value={String(settings.think)}
            onChange={(next) =>
              void change({ think: ways.find((way) => String(way) === next) ?? null })
            }
            options={ways.map((way) => ({ value: String(way), label: wordOf(way) }))}
          />
        )}
        <TextArea
          label={t('helper.instructions')}
          help={t('helper.instructionsText')}
          rows={4}
          value={instructions}
          onChange={(event) => {
            setInstructions(event.target.value)
          }}
        />
        <NumberField
          label={t('helper.context')}
          help={t('helper.contextText')}
          min={4096}
          max={1_048_576}
          step={4096}
          value={context}
          onChange={setContext}
        />
        <div>
          <Button type="submit" look="primary" disabled={!isChanged || context === null}>
            {t('models.save')}
          </Button>
        </div>
      </form>
    </Card>
  )
}
