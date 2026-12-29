import { NumberField as BaseNumber } from '@base-ui/react/number-field'
import { useTranslation } from 'react-i18next'
import { cx } from './cx'
import { Field, type Around } from './Field'
import styles from './Field.module.css'
import { Icon } from './Icon'

interface NumberFieldProps extends Around {
  value: number | null
  onChange: (value: number | null) => void
  min?: number
  max?: number
  step?: number
  format?: Intl.NumberFormatOptions
  unit?: string
  /** The label is read out but not shown, for a row that already has a title. */
  hideLabel?: boolean
  /** What counts while it is empty. */
  placeholder?: string
}

export function NumberField(props: NumberFieldProps) {
  const { label, help, error, disabled, unit, value, onChange, ...rest } = props
  const { hideLabel, placeholder, ...limits } = rest
  const { t, i18n } = useTranslation()
  const control = (
    <BaseNumber.Root
      disabled={disabled ?? false}
      value={value}
      onValueChange={onChange}
      locale={i18n.language === 'de' ? 'de-CH' : 'en-GB'}
      {...limits}
    >
      <BaseNumber.Group className={cx(styles.box, hideLabel && styles.alone)}>
        <BaseNumber.Input
          className={cx(styles.input, styles.number)}
          placeholder={placeholder}
          {...(hideLabel && { 'aria-label': label })}
        />
        {unit && <span className={styles.unit}>{unit}</span>}
        <BaseNumber.Decrement className={styles.step} aria-label={t('ui.less')}>
          <Icon name="minus" size={16} />
        </BaseNumber.Decrement>
        <BaseNumber.Increment className={styles.step} aria-label={t('ui.more')}>
          <Icon name="plus" size={16} />
        </BaseNumber.Increment>
      </BaseNumber.Group>
    </BaseNumber.Root>
  )
  if (hideLabel) return control
  return (
    <Field label={label} help={help} error={error} disabled={disabled ?? false}>
      {control}
    </Field>
  )
}
