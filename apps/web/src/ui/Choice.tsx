import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox'
import { Radio } from '@base-ui/react/radio'
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group'
import { Switch as BaseSwitch } from '@base-ui/react/switch'
import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { useId, type ReactNode } from 'react'
import styles from './choice.module.css'
import { useOffline } from './offline'
import { cx } from './cx'
import { Icon } from './Icon'
import type { Option } from './Select'

interface OnOff {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}

/** Takes effect at once. If something has to be saved first, use a checkbox. */
export function Switch({ label, checked, onChange, disabled = false }: OnOff & { label: string }) {
  const offline = useOffline()
  return (
    <BaseSwitch.Root
      className={styles.switch}
      aria-label={label}
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled || offline}
    >
      <BaseSwitch.Thumb className={styles.thumb} />
    </BaseSwitch.Root>
  )
}

interface CheckboxProps extends OnOff {
  label: string
  hint?: string
  hideLabel?: boolean
  /** Some of what it stands for is chosen. */
  partly?: boolean
}

export function Checkbox(props: CheckboxProps) {
  const { label, hint, hideLabel, partly, checked, onChange, disabled } = props
  const box = (
    <BaseCheckbox.Root
      className={styles.checkbox}
      checked={checked}
      indeterminate={partly ?? false}
      onCheckedChange={onChange}
      disabled={disabled ?? false}
      {...(hideLabel && { 'aria-label': label })}
    >
      <BaseCheckbox.Indicator>
        <Icon name={partly ? 'minus' : 'check'} size={16} />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  )
  if (hideLabel) return box
  return (
    <label className={styles.line}>
      {box}
      <span className={styles.words}>
        {label}
        {hint && <span className={styles.hint}>{hint}</span>}
      </span>
    </label>
  )
}

interface OneOf<Value extends string> {
  label: string
  value: Value
  onChange: (value: Value) => void
}

export function RadioGroup<Value extends string>(
  props: OneOf<Value> & {
    /** The label is read out but not shown, below a title that says the same. */
    hideLabel?: boolean
    options: readonly (Option<Value> & { hint?: string })[]
  },
) {
  const { label, hideLabel, value, onChange, options } = props
  const id = useId()
  return (
    <BaseRadioGroup
      className={styles.group}
      aria-labelledby={id}
      value={value}
      onValueChange={onChange}
    >
      <span id={id} className={hideLabel ? 'visuallyHidden' : styles.legend}>
        {label}
      </span>
      {options.map((option) => (
        <label key={option.value} className={styles.line}>
          <Radio.Root value={option.value} className={styles.radio}>
            <Radio.Indicator className={styles.dot} keepMounted />
          </Radio.Root>
          <span className={styles.words}>
            {option.label}
            {option.hint && <span className={styles.hint}>{option.hint}</span>}
          </span>
        </label>
      ))}
    </BaseRadioGroup>
  )
}

/** A group in which exactly one is always chosen: pressing the chosen one again changes nothing. */
const keepOne =
  <Value extends string>(onChange: (value: Value) => void) =>
  (next: Value[]) => {
    const [chosen] = next
    if (chosen !== undefined) onChange(chosen)
  }

/** 2 to 4 short options side by side. */
export function Segmented<Value extends string>(
  props: OneOf<Value> & { options: readonly Option<Value>[] },
) {
  const { label, value, onChange, options } = props
  return (
    <ToggleGroup
      className={styles.segments}
      aria-label={label}
      value={[value]}
      onValueChange={keepOne(onChange)}
    >
      {options.map((option) => (
        <Toggle key={option.value} value={option.value} className={styles.segment}>
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  )
}

/** Options shown as small pictures of their effect. */
export function ChoiceTiles<Value extends string>(
  props: OneOf<Value> & {
    options: readonly (Option<Value> & { preview: ReactNode })[]
    /** For previews with something to see in them. */
    large?: boolean
    /** The previews are icons. */
    icons?: boolean
  },
) {
  const { label, value, onChange, options, large, icons } = props
  return (
    <ToggleGroup
      className={cx(styles.tiles, large && styles.large, icons && styles.icons)}
      aria-label={label}
      value={[value]}
      onValueChange={keepOne(onChange)}
    >
      {options.map((option) => (
        <Toggle key={option.value} value={option.value} className={styles.tile}>
          <span className={styles.preview}>{option.preview}</span>
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  )
}
