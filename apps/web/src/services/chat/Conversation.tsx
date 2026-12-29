import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Message, Part } from '../../sample/chats'
import { Button, cx, Icon, IconButton, toast } from '../../ui'
import styles from './chat.module.css'

function Code({ code }: { code: string }) {
  const { t } = useTranslation()
  return (
    <div className={styles.code}>
      <pre tabIndex={0}>
        <code>{code}</code>
      </pre>
      <IconButton
        icon="copy"
        size="small"
        label={t('chat.copyCode')}
        onClick={() => {
          navigator.clipboard.writeText(code).then(
            () => {
              toast.done(t('chat.codeCopied'))
            },
            () => {
              toast.failed(t('errors.notCopied'), t('errors.notCopiedText'))
            },
          )
        }}
      />
    </div>
  )
}

/** Filled in from the action itself and not from the model's words. */
function Proposal({ part }: { part: Extract<Part, { kind: 'proposal' }> }) {
  const { t } = useTranslation()
  const [answer, setAnswer] = useState<'run' | 'cancelled'>()
  return (
    <div className={styles.proposal} role="group" aria-label={part.title}>
      <p className={styles.strong}>{part.title}</p>
      <p>{part.text}</p>
      {answer ? (
        <p className={styles.quiet}>{t(`helper.${answer}`)}</p>
      ) : (
        <div className={styles.buttons}>
          <Button
            size="small"
            onClick={() => {
              setAnswer('cancelled')
            }}
          >
            {t('ui.cancel')}
          </Button>
          <Button
            size="small"
            look="primary"
            onClick={() => {
              setAnswer('run')
              part.run()
            }}
          >
            {part.button}
          </Button>
        </div>
      )}
    </div>
  )
}

function MessageView({ message }: { message: Message }) {
  const { t } = useTranslation()
  const { from, parts, writing } = message
  return (
    <li className={cx(styles.message, from === 'person' && styles.own)}>
      <span className="visuallyHidden">{t(`chat.from.${from}`)}</span>
      {parts.map((part, index) => {
        const key = `${part.kind} ${String(index)}`
        if (part.kind === 'text') return <p key={key}>{part.text}</p>
        if (part.kind === 'code') return <Code key={key} code={part.code} />
        if (part.kind === 'proposal') return <Proposal key={key} part={part} />
        return (
          <p key={key} className={styles.tool}>
            <Icon name="eye" size={16} />
            {part.text}
          </p>
        )
      })}
      {writing && parts.length === 0 && <p className={styles.quiet}>{t('chat.thinking')}</p>}
    </li>
  )
}

/** The messages. Follows the newest one until somebody scrolls up. */
export function Conversation({
  messages,
  narrow,
}: {
  messages: readonly Message[]
  narrow?: boolean
}) {
  const { t } = useTranslation()
  const holder = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  useEffect(() => {
    const element = holder.current
    if (element && following.current) element.scrollTop = element.scrollHeight
  }, [messages])
  return (
    <div
      ref={holder}
      className={cx(styles.scroller, narrow && styles.narrow)}
      tabIndex={0}
      role="log"
      aria-label={t('chat.conversation')}
      onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
        following.current = scrollHeight - scrollTop - clientHeight < 40
      }}
    >
      <ol className={styles.messages}>
        {messages.map((message) => (
          <MessageView key={message.id} message={message} />
        ))}
      </ol>
    </div>
  )
}
