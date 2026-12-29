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
