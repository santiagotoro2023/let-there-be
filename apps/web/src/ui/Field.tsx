import { Field as Base } from '@base-ui/react/field'
import { NumberField as BaseNumber } from '@base-ui/react/number-field'
import type { ComponentProps, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cx } from './cx'
import styles from './Field.module.css'
import { Icon } from './Icon'

interface Around {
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
  }

export function TextField({ label, help, error, disabled, code, ...input }: TextFieldProps) {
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

interface NumberFieldProps extends Around {
  value: number | null
  onChange: (value: number | null) => void
  min?: number
  max?: number
  step?: number
  format?: Intl.NumberFormatOptions
  unit?: string
}

export function NumberField(props: NumberFieldProps) {
  const { label, help, error, disabled, unit, value, onChange, ...limits } = props
  const { t, i18n } = useTranslation()
  return (
    <Field label={label} help={help} error={error} disabled={disabled ?? false}>
      <BaseNumber.Root
        value={value}
        onValueChange={onChange}
        locale={i18n.language === 'de' ? 'de-CH' : 'en-GB'}
        {...limits}
      >
        <BaseNumber.Group className={styles.box}>
          <BaseNumber.Input className={cx(styles.input, styles.number)} />
          {unit && <span className={styles.unit}>{unit}</span>}
          <BaseNumber.Decrement className={styles.step} aria-label={t('ui.less')}>
            <Icon name="minus" size={16} />
          </BaseNumber.Decrement>
          <BaseNumber.Increment className={styles.step} aria-label={t('ui.more')}>
            <Icon name="plus" size={16} />
          </BaseNumber.Increment>
        </BaseNumber.Group>
      </BaseNumber.Root>
    </Field>
  )
}
