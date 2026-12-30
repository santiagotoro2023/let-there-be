import type { AppActivity, ChatStep, Proposal } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { useProblems } from '../../app/problems'
import { openTasks } from '../../app/tasks/open'
import { call, callConfirmed, Refused } from '../../server/api'
import { askAgain } from '../../server/queries'
import { Button, Icon, LinkButton, Spinner } from '../../ui'
import styles from './steps.module.css'

type Look = Extract<ChatStep, { type: 'read' }>

/** What the helper looked at, one quiet line each. */
export function Looks({ steps }: { steps: readonly ChatStep[] }) {
  const { t } = useTranslation()
  const { appOf } = useApps()
  const wordsOf = ({ tool, app, about }: Look) =>
    t(`helper.did.${tool as 'ollama.model'}`, {
      name: (app && appOf(app)?.name) ?? app ?? '',
      about,
    })
  const looks = steps.filter((step) => step.type === 'read')
  if (looks.length === 0) return null
  return (
    <ul className={styles.looks}>
      {looks.map((step) => (
        <li key={step.id}>
          {step.state === 'running' ? (
            <Spinner />
          ) : (
            <Icon name={step.state === 'done' ? 'eye' : 'warning-diamond'} size={16} />
          )}
          {step.state === 'failed' ? t('helper.didFail', { what: wordsOf(step) }) : wordsOf(step)}
        </li>
      ))}
    </ul>
  )
}

/** Says yes or no to what the helper proposes. Gives back what went wrong, if something did. */
function useDeciding(chat: string) {
  const { say } = useProblems()
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState<Record<string, string>>({})
  const decide = async (
    { id, app, kind, level, object }: Proposal,
    how: 'run' | 'cancel',
  ): Promise<boolean> => {
    const path = `/chats/${chat}/proposals/${id}/${how}`
    try {
      if (how === 'run' && level === 2) {
        // The card is the dialog: it has said what will happen, in the words of the action.
        const deed = { action: kind as AppActivity, object: `${app}/${object}` }
        await callConfirmed(deed, 'POST', path)
      } else await call('POST', path)
      return true
    } catch (error) {
      setWrong((before) => ({ ...before, [id]: say(error) }))
      return false
    } finally {
      await askAgain(`/chats/${chat}`, `/apps/${app}`, '/tasks')
    }
  }
  return {
    ...{ busy, wrong },
    /** One after the other. If one fails, the others wait for another word. */
    decide: async (all: readonly Proposal[], how: 'run' | 'cancel') => {
      setBusy(true)
      setWrong({})
      for (const one of all) if (!(await decide(one, how))) break
      setBusy(false)
    },
  }
}

const open = ({ state }: Proposal) => state === 'open' || state === 'failed'

/**
 * What the helper would do. The words come from the action, not from the model, and only a click runs
 * it (docs/HELPER.md, "Acting").
 */
export function Proposals({
  chat,
  steps,
  waits,
}: {
  chat: string
  steps: readonly ChatStep[]
  /** The answer is not finished, so more may come. */
  waits: boolean
}) {
  const { t } = useTranslation()
  const { appOf } = useApps()
  const { say } = useProblems()
  const { busy, wrong, decide } = useDeciding(chat)
  const all = steps.filter((step) => step.type === 'proposal')
  const left = all.filter(open)
  if (all.length === 0) return null
  return (
    <div className={styles.proposals}>
      {all.map((proposal) => {
        const { id, app, kind, level, object, input, state, problem, task } = proposal
        const deed = kind as 'ollama.model.copy'
        const failure = problem ? say(new Refused(problem)) : wrong[id]
        const name = appOf(app)?.name ?? app
        const { to, minutes } = input as { to?: string; minutes?: number }
        return (
          <section key={id} className={styles.proposal} aria-label={t('helper.proposal')}>
            <p className={styles.deed}>
              {t(`helper.deeds.${deed}.title`, { name: object, to: to ?? '' })}
            </p>
            <p className={styles.text}>
              {t(`helper.deeds.${deed}.text`)}
              {minutes !== undefined &&
                ` ${minutes === -1 ? t('helper.always') : t('helper.minutes', { count: minutes })}`}
            </p>
            <p className={styles.where}>{name}</p>
            {failure && state !== 'done' && (
              <p className={styles.failure} role="alert">
                {failure}
              </p>
            )}
            {open(proposal) ? (
              <div className={styles.buttons}>
                <Button
                  size="small"
                  disabled={busy || waits}
                  onClick={() => void decide([proposal], 'cancel')}
                >
                  {t('ui.cancel')}
                </Button>
                <Button
                  size="small"
                  look={level === 2 ? 'danger' : 'primary'}
                  disabled={busy || waits}
                  onClick={() => void decide([proposal], 'run')}
                >
                  {state === 'failed' ? t('problems.again') : t(`helper.deeds.${deed}.do`)}
                </Button>
              </div>
            ) : (
              <p className={styles.fate} role="status">
                {state === 'running' ? <Spinner /> : null}
                {state === 'cancelled'
                  ? t('helper.cancelled')
                  : state === 'running'
                    ? t('helper.running')
                    : t(task ? 'helper.begun' : 'helper.done')}
                {task && (
                  <LinkButton
                    onClick={() => {
                      openTasks(task)
                    }}
                  >
                    {t('helper.task')}
                  </LinkButton>
                )}
              </p>
            )}
          </section>
        )
      })}
      {left.length > 1 && left.every(({ level }) => level === 1) && (
        <div>
          <Button size="small" disabled={busy || waits} onClick={() => void decide(left, 'run')}>
            {t('helper.runAll', { count: left.length })}
          </Button>
        </div>
      )}
    </div>
  )
}
