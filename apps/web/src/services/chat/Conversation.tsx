import type { AnswerFacts, Chat, ChatMessage } from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { useLocale } from '../../i18n/format'
import { Refused } from '../../server/api'
import { Button, copyText, cx, Disclosure, IconButton, Spinner, TextArea, toast } from '../../ui'
import { LeadContext, Markdown } from '../../ui/Markdown'
import type { Writing } from './chats'
import { isPage } from './isPage'
import { Pictures } from './Pictures'
import { Looks, Proposals } from './Steps'
import styles from './chat.module.css'

/** Whoever scrolls up by more than this wants to stay there. */
const nearEnd = 40

export interface ConversationProps {
  chat: Pick<Chat, 'id' | 'kind'>
  messages: readonly ChatMessage[]
  writing: Writing | undefined
  /** Asks a question again, with other words if there are any. Without it, nothing can be changed. */
  onAgain?: ((message: string, text?: string) => Promise<boolean>) | undefined
  /** Beside a page, where there is less room. */
  narrow?: boolean
}

function CopyButton({ text }: { text: string }) {
  const { t } = useTranslation()
  return (
    <IconButton
      icon="copy"
      size="small"
      look="quiet"
      label={t('chat.copy')}
      onClick={() => {
        copyText(text).then(
          () => {
            toast.done(t('chat.copied'))
          },
          () => {
            toast.failed(t('ui.notCopied'), t('ui.notCopiedText'))
          },
        )
      }}
    />
  )
}

/** One's own words. Changing them asks again and forgets what came after. */
function Question({
  message: { id, text, pictures },
  onAgain,
}: { message: ChatMessage } & Pick<ConversationProps, 'onAgain'>) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string>()
  const [busy, setBusy] = useState(false)
  const send = async () => {
    if (!onAgain || !draft?.trim()) return
    setBusy(true)
    const worked = await onAgain(id, draft)
    setBusy(false)
    if (worked) setDraft(undefined)
  }
  if (draft !== undefined) {
    return (
      <form
        className={styles.edit}
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <TextArea
          label={t('chat.edit')}
          help={t('chat.editText')}
          rows={3}
          autoFocus
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setDraft(undefined)
          }}
        />
        <div className={styles.buttons}>
          <Button
            size="small"
            onClick={() => {
              setDraft(undefined)
            }}
          >
            {t('ui.cancel')}
          </Button>
          <Button size="small" look="primary" type="submit" busy={busy} disabled={!draft.trim()}>
            {t('chat.send')}
          </Button>
        </div>
      </form>
    )
  }
  return (
    <>
      <div className={styles.asked}>
        <Pictures ids={pictures} />
        <p className={styles.own}>{text}</p>
      </div>
      <div className={styles.tools}>
        {onAgain && (
          <IconButton
            icon="pencil"
            size="small"
            look="quiet"
            label={t('chat.edit')}
            onClick={() => {
              setDraft(text)
            }}
          />
        )}
        <CopyButton text={text} />
      </div>
    </>
  )
}

/** How fast it was, for whoever chooses between two models. */
function useFacts() {
  const { t } = useTranslation()
  const locale = useLocale()
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  return ({ tokens, writingMs, readingMs, loadingMs }: AnswerFacts) => {
    const all = (writingMs + readingMs + loadingMs) / 1000
    return [
      t('chat.took', { seconds: number.format(all) }),
      writingMs > 0 && t('chat.speed', { speed: number.format(tokens / (writingMs / 1000)) }),
    ].filter((part) => part !== false)
  }
}

function Answer({
  chat,
  message,
  writing,
  isLast,
  onAgain,
}: {
  chat: string
  message: ChatMessage
  writing: Writing | undefined
  isLast: boolean
  onAgain: (() => void) | undefined
}) {
  const { t } = useTranslation()
  const { say } = useProblems()
  const factsOf = useFacts()
  const { state, problem, model, facts } = message
  const { text, thinking, steps } = writing ?? message
  const isWriting = state === 'writing'
  const ended = [
    state === 'stopped' && t('chat.stopped'),
    facts?.isCut && t('chat.cut'),
    state === 'done' && !text && steps.length === 0 && t('chat.nothing'),
  ].filter((part) => typeof part === 'string')
  return (
    <>
      {thinking && (
        <Disclosure label={t('chat.thought')}>
          <div className={styles.thinking}>
            <Markdown text={thinking} />
          </div>
        </Disclosure>
      )}
      <Looks steps={steps} />
      {text && <Markdown text={text} />}
      <Proposals chat={chat} steps={steps} waits={isWriting} />
      {isWriting && !text && (
        <p className={styles.quiet}>
          <Spinner />
          {writing?.isLoading
            ? t('chat.loading', { model })
            : t(thinking ? 'chat.thinks' : 'chat.reads')}
        </p>
      )}
      {problem && (
        <p className={styles.problem} role="alert">
          {say(new Refused(problem))}
        </p>
      )}
      {ended.length > 0 && <p className={styles.quiet}>{ended.join(' ')}</p>}
      {!isWriting && (
        <div className={cx(styles.tools, isLast && styles.stays)}>
          {text && <CopyButton text={text} />}
          {onAgain && (
            <IconButton
              icon="reload"
              size="small"
              look="quiet"
              label={t('chat.again')}
              onClick={onAgain}
            />
          )}
          <span className={styles.facts}>
            {[model, ...(facts ? factsOf(facts) : [])].filter(Boolean).join(', ')}
          </span>
        </div>
      )}
    </>
  )
}

/** The messages. Follows the newest one until somebody scrolls up. */
export function Conversation({ chat, messages, writing, onAgain, narrow }: ConversationProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  /** Only the helper knows the pages of this app. */
  const leadTo = (path: string) => {
    if (chat.kind === 'chat' || !isPage(path)) return undefined
    return () => void navigate({ href: path })
  }
  const holder = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const count = messages.length
  // Whoever has just asked something wants to see the answer.
  useEffect(() => {
    following.current = true
  }, [count])
  useEffect(() => {
    const element = holder.current
    if (element && following.current) element.scrollTop = element.scrollHeight
  }, [messages, writing])
  const last = messages.at(-1)
  return (
    <div
      ref={holder}
      className={styles.scroller}
      tabIndex={0}
      role="region"
      aria-label={t('chat.conversation')}
      onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
        following.current = scrollHeight - scrollTop - clientHeight < nearEnd
      }}
    >
      <LeadContext value={leadTo}>
        <ol className={cx(styles.messages, narrow && styles.narrow)}>
          {messages.map((message, place) => {
            const { id, role } = message
            const question = messages[place - 1]
            return (
              <li key={id} className={cx(styles.message, role === 'user' && styles.mine)}>
                <span className="visuallyHidden">{t(`chat.from.${role}`)}</span>
                {role === 'user' ? (
                  <Question message={message} onAgain={onAgain} />
                ) : (
                  <Answer
                    chat={chat.id}
                    message={message}
                    writing={writing?.message === id ? writing : undefined}
                    isLast={message === last}
                    onAgain={
                      // Further up it would take away everything that was said since.
                      onAgain && message === last && question?.role === 'user'
                        ? () => void onAgain(question.id)
                        : undefined
                    }
                  />
                )}
              </li>
            )
          })}
        </ol>
      </LeadContext>
      {/* Not every word: whoever listens to the page hears when it is worth reading. */}
      <p className="visuallyHidden" role="status">
        {last?.role === 'assistant' &&
          t(last.state === 'writing' ? 'chat.isWriting' : 'chat.isDone')}
      </p>
    </div>
  )
}
