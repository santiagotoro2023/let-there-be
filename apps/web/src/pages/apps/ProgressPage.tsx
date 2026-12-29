import { Link, useParams } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useTellHelper } from '../../app/helper/context'
import { Stage } from '../../app/shell'
import { installSteps, install, useTasks, type InstallTask } from '../../sample/tasks'
import {
  Button,
  buttonClass,
  Card,
  cx,
  Disclosure,
  Icon,
  LogView,
  Section,
  Spinner,
  type LogLine,
} from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import styles from './apps.module.css'

function Step({ task, index }: { task: InstallTask; index: number }) {
  const { t } = useTranslation()
  const step = installSteps[index]
  if (!step) return null
  const done = index < task.took.length
  const current = index === task.step && !done
  const failed = current && task.state === 'failed'
  const took = task.took[index]
  return (
    <li
      className={cx(styles.step, (done || current) && styles.reached, failed && styles.failed)}
      aria-current={current ? 'step' : undefined}
    >
      <span className={cx(styles.sign, done && styles.yes)}>
        {failed ? (
          <Icon name="warning-diamond" size={16} />
        ) : done ? (
          <Icon name="check" size={16} />
        ) : current ? (
          <Spinner />
        ) : (
          <span className={styles.waiting} />
        )}
      </span>
      {t(`progress.steps.${step}`)}
      <span className={styles.took}>
        {failed ? t('progress.stopped') : took !== undefined && t('progress.took', { count: took })}
      </span>
    </li>
  )
}

/** An installation, running, done or failed (docs/PROVISIONING.md section 3). */
export function ProgressPage() {
  const { t } = useTranslation()
  const { id } = useParams({ from: '/app/add/$id/progress' })
  const task = useTasks().find(({ app }) => app === id)
  const failed = task?.state === 'failed'
  const taskName = task?.name
  useTellHelper(
    failed && taskName !== undefined
      ? {
          name: t('progress.failed', { name: taskName }),
          suggestions: [
            {
              question: t('helper.ask.failed'),
              answer: [
                { kind: 'tool', text: t('helper.read.log', { name: taskName }) },
                { kind: 'text', text: t('helper.say.failed', { name: taskName }) },
              ],
            },
          ],
        }
      : undefined,
  )
  if (!task) return <NotFoundPage />
  const { name, address, state, step } = task

  const log: LogLine[] = installSteps.slice(0, step + 1).map((one, index) => ({
    id: one,
    text: `${String(index + 1)}/${String(installSteps.length)} ${one}`,
  }))
  if (state === 'failed') {
    log.push({ id: 'failed', text: 'health check: no answer on :80 after 120 s', tone: 'bad' })
  }

  const texts = {
    running: {
      title: t('progress.running', { name }),
      description: t('progress.runningText'),
    },
    done: { title: t('progress.done', { name }), description: address },
    failed: {
      title: t('progress.failed', { name }),
      description: t('progress.failedText'),
    },
  }[state]

  return (
    <Stage
      title={texts.title}
      description={texts.description}
      actions={
        state === 'done' ? (
          <Link to="/a/$app" params={{ app: id }} className={buttonClass({ look: 'primary' })}>
            {t('apps.open', { name })}
          </Link>
        ) : (
          state === 'failed' && (
            <>
              <Link to="/add/$id" params={{ id }} className={buttonClass()}>
                {t('progress.change')}
              </Link>
              <Button
                look="primary"
                onClick={() => {
                  install({ app: id, name, address })
                }}
              >
                {t('progress.again')}
              </Button>
            </>
          )
        )
      }
    >
      <Section title={t('progress.title')}>
        <Card>
          <ol className={styles.steps}>
            {installSteps.map((one, index) => (
              <Step key={one} task={task} index={index} />
            ))}
          </ol>
        </Card>
      </Section>
      {/* Opens by itself when something failed: then it is what people look for. */}
      <Disclosure key={state} label={t('progress.log')} open={state === 'failed'}>
        <LogView label={t('progress.log')} lines={log} height={200} />
      </Disclosure>
    </Stage>
  )
}
