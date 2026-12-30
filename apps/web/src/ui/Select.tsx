import { Combobox as BaseCombobox } from '@base-ui/react/combobox'
import { Select as Base } from '@base-ui/react/select'
import { useTranslation } from 'react-i18next'
import { cx } from './cx'
import field from './Field.module.css'
import { Field } from './Field'
import styles from './floating.module.css'
import { Icon } from './Icon'

export interface Option<Value extends string = string> {
  value: Value
  label: string
}

interface SelectProps<Value extends string> {
  label: string
  /** The label is read out but not shown, for a row that already has a title. */
  hideLabel?: boolean
  options: readonly Option<Value>[]
  value: Value
  onChange: (value: Value) => void
  help?: string
  disabled?: boolean
}

export function Select<Value extends string>(props: SelectProps<Value>) {
  const { label, hideLabel, options, value, onChange, help, disabled } = props
  const control = (
    <Base.Root
      items={options}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
      }}
      disabled={disabled ?? false}
    >
      <Base.Trigger
        className={cx(field.box, field.select)}
        {...(hideLabel && { 'aria-label': label })}
      >
        <Base.Value className={field.value} />
        <Base.Icon className={field.icon}>
          <Icon name="chevron-down" size={16} />
        </Base.Icon>
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner
          className={styles.positioner}
          sideOffset={4}
          align="start"
          alignItemWithTrigger={false}
        >
          <Base.Popup className={styles.popup}>
            <Base.List aria-label={label}>
              {options.map((option) => (
                <Base.Item key={option.value} value={option.value} className={styles.item}>
                  <Base.ItemText className={styles.text}>{option.label}</Base.ItemText>
                  <Base.ItemIndicator>
                    <Icon name="check" size={16} />
                  </Base.ItemIndicator>
                </Base.Item>
              ))}
            </Base.List>
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  )
  if (hideLabel) return control
  return (
    <Field label={label} help={help} disabled={disabled ?? false}>
      {control}
    </Field>
  )
}

interface ComboboxProps<Value extends string> {
  label: string
  options: readonly Option<Value>[]
  value: Value | null
  onChange: (value: Value | null) => void
  placeholder?: string
  help?: string
  error?: string
}

/** A select one can type into, for more than about ten options. */
export function Combobox<Value extends string>(props: ComboboxProps<Value>) {
  const { label, options, value, onChange, placeholder, help, error } = props
  const { t } = useTranslation()
  return (
    <Field label={label} help={help} error={error}>
      <BaseCombobox.Root
        items={options}
        value={options.find((option) => option.value === value) ?? null}
        // Escape would empty it and keep the sheet open. It should leave, like everywhere else.
        onInputValueChange={(text, details) => {
          if (details.reason === 'escape-key' && text === '' && value !== null) details.cancel()
        }}
        onValueChange={(option, details) => {
          if (details.reason === 'escape-key') {
            details.cancel()
            details.allowPropagation()
          } else onChange(option?.value ?? null)
        }}
      >
        <BaseCombobox.InputGroup className={field.box}>
          <BaseCombobox.Input className={field.input} placeholder={placeholder} />
          <BaseCombobox.Trigger className={field.step} aria-label={t('ui.showOptions')}>
            <Icon name="chevron-down" size={16} />
          </BaseCombobox.Trigger>
        </BaseCombobox.InputGroup>
        <BaseCombobox.Portal>
          <BaseCombobox.Positioner className={styles.positioner} sideOffset={4} align="start">
            <BaseCombobox.Popup className={styles.popup}>
              <BaseCombobox.Empty>
                <div className={styles.empty}>{t('ui.noMatch')}</div>
              </BaseCombobox.Empty>
              <BaseCombobox.List aria-label={label}>
                {(option: Option<Value>) => (
                  <BaseCombobox.Item key={option.value} value={option} className={styles.item}>
                    <span className={styles.text}>{option.label}</span>
                    <BaseCombobox.ItemIndicator>
                      <Icon name="check" size={16} />
                    </BaseCombobox.ItemIndicator>
                  </BaseCombobox.Item>
                )}
              </BaseCombobox.List>
            </BaseCombobox.Popup>
          </BaseCombobox.Positioner>
        </BaseCombobox.Portal>
      </BaseCombobox.Root>
    </Field>
  )
}
