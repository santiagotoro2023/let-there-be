import { Field as Base } from '@base-ui/react/field'
import type { ComponentProps, ReactNode } from 'react'
import { cx } from './cx'
import styles from './Field.module.css'

export interface Around {
  label: string
  /** Below the field. An error takes its place. */
  help?: ReactNode
  /** What is wrong and what to do about it. */
  error?: string | undefined
  disabled?: boolean
}

/** Label above, always visible. Help or error below. */
function Field({
  label,
  help,
  error,
  disabled = false,
  children,
}: Around & { children: ReactNode }) {
  return (
    <Base.Root className={styles.field} invalid={Boolean(error)} disabled={disabled}>
      <Base.Label className={styles.label}>{label}</Base.Label>
      {children}
      {error ? (
        <Base.Error className={styles.error} match>
          {error}
        </Base.Error>
      ) : (
        help && <Base.Description className={styles.help}>{help}</Base.Description>
      )}
    </Base.Root>
  )
}

export { Field }

type TextFieldProps = Around &
  Omit<ComponentProps<typeof Base.Control>, 'className'> & {
    /** For what a machine reads: addresses, paths, keys. */
    code?: boolean
    /** The label is read out but not shown, for a row that already has a title. */
    hideLabel?: boolean
  }

export function TextField(props: TextFieldProps) {
  const { label, help, error, disabled, code, hideLabel, ...input } = props
  if (hideLabel) {
    return (
      <Base.Control
        className={cx(styles.box, styles.alone, code && styles.code)}
        aria-label={label}
        disabled={disabled ?? false}
        {...input}
      />
    )
  }
  return (
    <Field label={label} help={help} error={error} disabled={disabled ?? false}>
      <Base.Control className={cx(styles.box, code && styles.code)} {...input} />
    </Field>
  )
}

type TextAreaProps = Around & Omit<ComponentProps<'textarea'>, 'className'> & { code?: boolean }

export function TextArea({ label, help, error, disabled, code, ...area }: TextAreaProps) {
  return (
    <Field label={label} help={help} error={error} disabled={disabled ?? false}>
      <Base.Control
        render={<textarea {...area} />}
        className={cx(styles.box, styles.area, code && styles.code)}
      />
    </Field>
  )
}
