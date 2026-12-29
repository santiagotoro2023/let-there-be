import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ask, helperChat, stopWriting, useChats } from '../../sample/chats'
import { useHouse } from '../../sample/house'
import { Conversation } from '../../services/chat/Conversation'
import { Button, Composer, Icon, IconButton } from '../../ui'
import { closeHelper, usePageContext, type Suggestion } from './context'
import styles from './Helper.module.css'

/** A chat beside the page that knows the page (docs/HELPER.md). */
export function Helper() {
  const { t } = useTranslation()
  const chats = useChats()
  const { problems, appOf } = useHouse()
  const page = usePageContext()
  /** The page somebody does not want it to see. */
  const [hidden, setHidden] = useState<string>()
  const seen = page && page.name !== hidden ? page : undefined
  const chat = chats.find(({ id }) => id === helperChat)
  const writing = chat?.messages.at(-1)?.writing

  const general: Suggestion[] = [
    {
      question: t('helper.ask.attention'),
      answer: [
        { kind: 'tool', text: t('helper.read.states') },
        {
          kind: 'text',
          text:
            problems.length === 0
              ? t('helper.say.allWell')
              : problems
                  .map(({ app, kind }) =>
                    t(`home.problem.${kind}`, { name: appOf(app)?.name ?? app }),
                  )
                  .join(' '),
        },
      ],
    },
    {
      question: t('helper.ask.add'),
      answer: [{ kind: 'text', text: t('helper.say.add') }],
    },
  ]
  const suggestions = [...(seen?.suggestions ?? []), ...general].slice(0, 3)
  const send = (question: string, answer: Suggestion['answer']) => {
    ask(helperChat, question, answer, question)
  }

  return (
    <aside className={styles.helper} aria-label={t('helper.title')}>
      <div className={styles.head}>
        <h2 className={styles.title}>{t('helper.title')}</h2>
        <IconButton icon="close" label={t('ui.close')} keys={['Ctrl', 'J']} onClick={closeHelper} />
      </div>
      <Conversation messages={chat?.messages ?? []} narrow />
      <div className={styles.foot}>
        {!writing && (
          <ul className={styles.suggestions} aria-label={t('helper.suggestions')}>
            {suggestions.map(({ question, answer }) => (
              <li key={question}>
                <Button
                  size="small"
                  onClick={() => {
                    send(question, answer)
                  }}
                >
                  {question}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {seen && (
          <p className={styles.seen}>
            <Icon name="eye" size={16} />
            <span className={styles.name}>{t('helper.sees', { name: seen.name })}</span>
            <IconButton
              icon="close"
              size="small"
              label={t('helper.hide', { name: seen.name })}
              onClick={() => {
                setHidden(seen.name)
              }}
            />
          </p>
        )}
        <Composer
          label={t('chat.message')}
          placeholder={t('helper.placeholder')}
          sendLabel={t('chat.send')}
          onSend={(text) => {
            send(text, [{ kind: 'text', text: t('chat.sampleAnswer') }])
          }}
          {...(writing && {
            stop: {
              label: t('chat.stop'),
              onStop: () => {
                stopWriting(helperChat)
              },
            },
          })}
        />
      </div>
    </aside>
  )
}
