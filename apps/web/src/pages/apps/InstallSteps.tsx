import { useTranslation } from 'react-i18next'
import { installSteps, type InstallTask } from '../../sample/tasks'
import { cx, Icon, Spinner } from '../../ui'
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

/** The steps of an installation with their state. */
export function InstallSteps({ task }: { task: InstallTask }) {
  return (
    <ol className={styles.steps}>
      {installSteps.map((one, index) => (
        <Step key={one} task={task} index={index} />
      ))}
    </ol>
  )
}
