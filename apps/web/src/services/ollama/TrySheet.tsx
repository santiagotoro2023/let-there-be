import type { App, LanguageModel, ModelCompared, ModelTried, ModelTry } from '@let-there-be/shared'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { useLocale } from '../../i18n/format'
import {
  Button,
  Card,
  Disclosure,
  NumberField,
  Row,
  Section,
  Sheet,
  Switch,
  TextArea,
} from '../../ui'
import { ask } from '../service'
import styles from './ollama.module.css'

interface TryProps {
  app: App
  model: LanguageModel
  onClose: () => void
}

/** Whether there is something to try with it, and somebody may let it work. */
export const canTry = (app: App, { abilities }: LanguageModel) =>
  app.actions.includes('talk') &&
  (abilities.includes('completion') || abilities.includes('embedding'))

interface Trial<Reply> {
  busy: boolean
  start: (question: object) => Promise<void>
  reply?: Reply
  wrong?: string
}

function useTrial<Reply>({ app }: TryProps, read: string): Trial<Reply> {
  const { say } = useProblems()
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<{ reply?: Reply; wrong?: string }>({})
  const start = async (question: object) => {
    setBusy(true)
    setFound({})
    try {
      setFound({ reply: await ask<Reply>(app, read, question) })
    } catch (error) {
      setFound({ wrong: say(error) })
    }
    setBusy(false)
  }
  return { busy, start, ...found }
}

function Frame({
  model,
  onClose,
  busy,
  ready,
  start,
  children,
}: Omit<TryProps, 'app'> & {
  busy: boolean
  ready: boolean
  start: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const form = useId()
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('models.try.title', { name: model.name })}
      description={t('models.try.text')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.close')}
          </Button>
          <Button
            type="submit"
            form={form}
            size="footer"
            look="primary"
            busy={busy}
            disabled={!ready}
          >
            {t('models.try.do')}
          </Button>
        </>
      }
    >
      <form
        id={form}
        className={styles.fields}
        onSubmit={(event) => {
          event.preventDefault()
          if (ready && !busy) start()
        }}
      >
        {children}
      </form>
    </Sheet>
  )
}

/** A space or a new line is a word too, and would be invisible. */
const visible = (word: string) => word.replaceAll('\n', '↵').replaceAll(' ', '␣')

function Writing(props: TryProps) {
  const { model } = props
  const { t } = useTranslation()
  const locale = useLocale()
  const [text, setText] = useState('')
  const [after, setAfter] = useState('')
  const [raw, setRaw] = useState(false)
  const [length, setLength] = useState<number | null>(100)
  const { busy, start, reply, wrong } = useTrial<ModelTried>(props, 'try')
  const fills = model.abilities.includes('insert')
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
  return (
    <Frame
      {...props}
      busy={busy}
      ready={text !== '' && length !== null}
      start={() => {
        const question: Omit<ModelTry, 'length'> = {
          ...{ name: model.name, text, raw },
          ...(after && { after }),
        }
        void start({ ...question, length })
      }}
    >
      <TextArea
        label={t(fills ? 'models.try.before' : 'models.try.prompt')}
        rows={4}
        value={text}
        error={wrong}
        onChange={(event) => {
          setText(event.target.value)
        }}
      />
      {fills && (
        <TextArea
          label={t('models.try.after')}
          help={t('models.try.afterText')}
          rows={3}
          value={after}
          onChange={(event) => {
            setAfter(event.target.value)
          }}
        />
      )}
      <Card>
        <Row
          title={t('models.try.raw')}
          description={t('models.try.rawText')}
          end={<Switch label={t('models.try.raw')} checked={raw} onChange={setRaw} />}
        />
        <Row
          title={t('models.try.length')}
          description={t('models.try.lengthText')}
          end={
            <NumberField
              label={t('models.try.length')}
              hideLabel
              min={1}
              max={512}
              value={length}
              onChange={setLength}
            />
          }
        />
      </Card>
      {reply && (
        <Section title={t('models.try.answer')}>
          <Card>
            <p className={styles.answer} role="status">
              {reply.text || t('models.try.nothing')}
            </p>
          </Card>
          {reply.thinking && (
            <Disclosure label={t('chat.thought')}>
              <p className={styles.text}>{reply.thinking}</p>
            </Disclosure>
          )}
          {reply.words.length > 0 && (
            <Disclosure label={t('models.try.sure')}>
              <Card>
                {reply.words.map(({ text: word, sure, others }, place) => (
                  <Row
                    key={place}
                    title={visible(word)}
                    {...(others.length > 0 && {
                      description: t('models.try.or', {
                        words: others
                          .map((one) => `${visible(one.text)} ${percent.format(one.sure)}`)
                          .join(', '),
                      }),
                    })}
                    value={percent.format(sure)}
                  />
                ))}
              </Card>
            </Disclosure>
          )}
          <Disclosure label={t('models.try.got')}>
            <pre className={styles.text} tabIndex={0}>
              {reply.prompt}
            </pre>
          </Disclosure>
        </Section>
      )}
    </Frame>
  )
}

function Comparing(props: TryProps) {
  const { model } = props
  const { t } = useTranslation()
  const locale = useLocale()
  const [texts, setTexts] = useState<[string, string]>(['', ''])
  const [one, two] = texts
  const { busy, start, reply, wrong } = useTrial<ModelCompared>(props, 'compare')
  return (
    <Frame
      {...props}
      busy={busy}
      ready={one !== '' && two !== ''}
      start={() => void start({ name: model.name, texts })}
    >
      <TextArea
        label={t('models.try.one')}
        rows={3}
        value={one}
        onChange={(event) => {
          setTexts([event.target.value, two])
        }}
      />
      <TextArea
        label={t('models.try.two')}
        rows={3}
        value={two}
        error={wrong}
        onChange={(event) => {
          setTexts([one, event.target.value])
        }}
      />
      {reply && (
        <Card>
          <div role="status">
            <Row
              title={t('models.try.alike')}
              description={t('models.try.alikeText', {
                numbers: new Intl.NumberFormat(locale).format(reply.numbers),
              })}
              value={new Intl.NumberFormat(locale, { style: 'percent' }).format(reply.alike)}
            />
          </div>
        </Card>
      )}
    </Frame>
  )
}

export const TrySheet = (props: TryProps) =>
  props.model.abilities.includes('completion') ? <Writing {...props} /> : <Comparing {...props} />
