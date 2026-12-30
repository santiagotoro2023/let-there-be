import type { Task, TaskDetails } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { agoIn, minutesSince, sizeIn, useLocale } from '../../i18n/format'
import { call, callConfirmed, Refused } from '../../server/api'
import { askAgain, useServer } from '../../server/queries'
import {
  Button,
  Card,
  ConfirmDialog,
  cx,
  Disclosure,
  EmptyState,
  Icon,
  LogView,
  Progress,
  Row,
  Sheet,
  Status,
  type IconName,
  type Tone,
} from '../../ui'
import { Loaded } from '../Loaded'
import { useProblems } from '../problems'
import { closeTasks, openTasks, useTasksState } from './open'
import styles from './tasks.module.css'

type Kind = 'backup.own' | 'host.place' | 'host.renew' | 'ollama.model.load'
type StepId = 'copy' | 'check' | 'tidy' | 'image' | 'number' | 'machine' | 'agent'

const tones: Record<Task['state'], Tone> = {
  waiting: 'idle',
  running: 'ok',
  undoing: 'warn',
  done: 'idle',
  failed: 'bad',
  undone: 'idle',
}

const signs: Partial<Record<TaskDetails['steps'][number]['state'], IconName>> = {
  done: 'check',
  failed: 'close',
  undone: 'undo',
  running: 'arrow-right',
}

function useTaskWords() {
  const { t } = useTranslation()
  const locale = useLocale()
  return {
    nameOf: ({ kind, thing }: Task) => {
      const what = t(`tasks.kinds.${kind as Kind}`)
      return thing ? t('tasks.named', { kind: what, thing }) : what
    },
    stateOf: ({ state }: Task) => t(`tasks.states.${state}`),
    whenOf: ({ createdAt }: Task) => agoIn(locale, minutesSince(createdAt)),
  }
}

/** One task: its steps, what went wrong, and what somebody can do about it. */
export function TaskSteps({ task }: { task: TaskDetails }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { attempt, say } = useProblems()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const { nameOf, stateOf } = useTaskWords()
  const { id, problem, steps, log, state, progress, canUndo, canRepeat } = task
  // With one step there is nothing to take back in between: it only ends.
  const isSingle = steps.length === 1
  const canStop = isSingle && state !== 'failed'
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'medium' })
  const act = async (run: () => Promise<unknown>) => {
    setBusy(true)
    const worked = await attempt(t('tasks.notChanged'), async () => {
      try {
        await run()
      } catch (error) {
        // It ended by itself a moment before. The sheet shows how.
        const isOver = canStop && error instanceof Refused && error.problem.code === 'conflict'
        if (!isOver) throw error
      } finally {
        await askAgain('/tasks')
      }
    })
    setBusy(false)
    if (worked) setAsking(false)
  }
  return (
    <>
      {problem && (
        <p className={styles.problem} role="alert">
          {problem.detail === 'space' || problem.detail === 'damaged'
            ? t(`tasks.problems.${problem.detail}`)
            : problem.detail === 'restored'
              ? t('tasks.problems.restored')
              : say(new Refused({ code: problem.code, detail: problem.detail }))}
        </p>
      )}
      {isSingle && !problem && !progress && <Status tone={tones[state]} word={stateOf(task)} />}
      {progress && !problem && (
        <Progress
          label={stateOf(task)}
          value={progress.done}
          max={progress.total}
          amount={t('tasks.progress', {
            done: sizeIn(locale, progress.done),
            total: sizeIn(locale, progress.total),
          })}
        />
      )}
      {!isSingle && (
        <ol className={styles.steps}>
          {steps.map((step) => {
            const sign = signs[step.state]
            return (
              <li
                key={step.id}
                className={cx(styles.step, step.state !== 'waiting' && styles.begun)}
                {...(step.state === 'running' && { 'aria-current': 'step' as const })}
              >
                <span className={cx(styles.sign, step.state === 'failed' && styles.bad)}>
                  {sign && <Icon name={sign} size={16} />}
                </span>
                {t(`tasks.steps.${step.id as StepId}`)}
                <span className="visuallyHidden">, {t(`tasks.stepStates.${step.state}`)}</span>
              </li>
            )
          })}
        </ol>
      )}
      {(canRepeat || (canUndo && (canStop || !isSingle))) && (
        <div className={styles.actions}>
          {canRepeat && (
            <Button busy={busy} onClick={() => void act(() => call('POST', `/tasks/${id}/repeat`))}>
              {t('tasks.again')}
            </Button>
          )}
          {canUndo && (canStop || !isSingle) && (
            <Button
              onClick={() => {
                setAsking(true)
              }}
            >
              {t(canStop ? 'tasks.stop' : 'ui.undo')}
            </Button>
          )}
        </div>
      )}
      {log.length > 0 && (
        // Whoever watches it fail sees why at once.
        <Disclosure key={state} label={t('tasks.log')} open={state === 'failed'}>
          <LogView
            label={t('tasks.log')}
            height={200}
            lines={log.map(({ at, text }, index) => ({
              id: index,
              time: time.format(new Date(at)),
              text,
            }))}
          />
        </Disclosure>
      )}
      <ConfirmDialog
        // Nothing is left to ask when it ends in the meantime.
        open={asking && canUndo}
        onClose={() => {
          setAsking(false)
        }}
        title={t(canStop ? 'tasks.stopAsk' : 'tasks.undoAsk', { name: nameOf(task) })}
        description={t(canStop ? 'tasks.stopText' : 'tasks.undoText')}
        confirm={t(canStop ? 'tasks.stop' : 'ui.undo')}
        busy={busy}
        onConfirm={() =>
          void act(() =>
            callConfirmed({ action: 'task.undo', object: id }, 'DELETE', `/tasks/${id}`),
          )
        }
      />
    </>
  )
}

function OneTask({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <>
      <div>
        <Button
          size="small"
          icon="arrow-left"
          onClick={() => {
            openTasks()
          }}
        >
          {t('tasks.all')}
        </Button>
      </div>
      <Loaded from={useServer<TaskDetails>(`/tasks/${id}`)}>
        {(task) => <TaskSteps task={task} />}
      </Loaded>
    </>
  )
}

function AllTasks({ tasks }: { tasks: readonly Task[] }) {
  const { t } = useTranslation()
  const { nameOf, stateOf, whenOf } = useTaskWords()
  if (tasks.length === 0) return <EmptyState title={t('status.noTasks')} text={t('tasks.none')} />
  return (
    <Card>
      {tasks.map((task) => (
        <Row
          key={task.id}
          title={nameOf(task)}
          description={whenOf(task)}
          end={<Status tone={tones[task.state]} word={stateOf(task)} />}
          onClick={() => {
            openTasks(task.id)
          }}
        />
      ))}
    </Card>
  )
}

/** Everything that goes on without a browser, from the status bar. */
export function TasksSheet() {
  const { t } = useTranslation()
  const { open, id } = useTasksState() ?? { open: false }
  const all = useServer<{ tasks: Task[] }>('/tasks')
  const { nameOf } = useTaskWords()
  const one = id === undefined ? undefined : all.data?.tasks.find((task) => task.id === id)
  return (
    <Sheet
      open={open}
      onClose={closeTasks}
      title={one ? nameOf(one) : t('tasks.title')}
      description={one ? undefined : t('tasks.text')}
    >
      {id === undefined ? (
        <Loaded from={all}>{({ tasks }) => <AllTasks tasks={tasks} />}</Loaded>
      ) : (
        <OneTask id={id} />
      )}
    </Sheet>
  )
}
