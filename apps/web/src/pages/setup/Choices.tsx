import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import type { ReactNode } from 'react'
import { cx } from '../../ui'
import styles from './setup.module.css'

export interface Choice<Value extends string> {
  value: Value
  title: string
  text?: string
  tile?: ReactNode
  disabled?: boolean
}

/** Large answers to the one question of a step. */
export function Choices<Value extends string>({
  label,
  value,
  onChange,
  options,
  two,
}: {
  label: string
  value: Value | undefined
  onChange: (value: Value) => void
  options: readonly Choice<Value>[]
  /** Side by side. */
  two?: boolean
}) {
  return (
    <RadioGroup
      className={cx(styles.choices, two && styles.two)}
      aria-label={label}
      value={value ?? null}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
      }}
    >
      {options.map(({ value: one, title, text, tile, disabled }) => (
        <Radio.Root
          key={one}
          value={one}
          className={styles.choice}
          nativeButton
          render={<button type="button" />}
          disabled={disabled ?? false}
        >
          {tile}
          <span className={styles.words}>
            <span className={styles.name}>{title}</span>
            {text && <span className={styles.text}>{text}</span>}
          </span>
        </Radio.Root>
      ))}
    </RadioGroup>
  )
}
