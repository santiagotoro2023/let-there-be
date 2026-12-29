import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { useState } from 'react'
import { cx } from './cx'
import fieldStyles from './Field.module.css'
import styles from './Swatches.module.css'
import { Tooltip } from './Tooltip'

interface SwatchesProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly { value: string; label: string; color: string }[]
  /** Offers any colour. `value` is then a colour as #rrggbb. */
  own?: {
    label: string
    /** Also offers a field to type it into, with this label. Safari does not let the keyboard into
     * its own field for colours. */
    code?: string
  }
}

/** Takes what is typed as soon as it is a colour. Until then the last one stays. */
function ColorCode({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const [typed, setTyped] = useState<string>()
  return (
    <input
      className={cx(fieldStyles.box, fieldStyles.code, styles.code)}
      aria-label={label}
      value={typed ?? value}
      maxLength={7}
      spellCheck={false}
      onChange={({ target }) => {
        setTyped(target.value)
        const digits = /^#?([\da-f]{6})$/i.exec(target.value.trim())?.[1]
        if (digits) onChange(`#${digits.toLowerCase()}`)
      }}
      onBlur={() => {
        setTyped(undefined)
      }}
    />
  )
}

/** Round colours of which one is chosen. */
export function Swatches({ label, value, onChange, options, own }: SwatchesProps) {
  const isOwn = !options.some((option) => option.value === value)
  const color = isOwn ? value : (options.find((o) => o.value === value)?.color ?? '#000000')
  return (
    <div className={cx(styles.swatches, styles.group)}>
      <ToggleGroup
        className={styles.swatches}
        aria-label={label}
        value={[value]}
        onValueChange={([next]: string[]) => {
          if (next) onChange(next)
        }}
      >
        {options.map((option) => (
          <Tooltip key={option.value} text={option.label}>
            <Toggle value={option.value} className={styles.swatch} aria-label={option.label}>
              <span className={styles.color} style={{ backgroundColor: option.color }} />
            </Toggle>
          </Tooltip>
        ))}
      </ToggleGroup>
      {own && (
        <Tooltip text={own.label}>
          <label className={styles.swatch} data-chosen={isOwn || undefined}>
            <span
              className={cx(styles.color, !isOwn && styles.any)}
              style={isOwn ? { backgroundColor: value } : undefined}
            />
            <input
              type="color"
              className={styles.well}
              aria-label={own.label}
              value={color}
              onChange={(event) => {
                onChange(event.target.value)
              }}
            />
          </label>
        </Tooltip>
      )}
      {own?.code && <ColorCode label={own.code} value={color} onChange={onChange} />}
    </div>
  )
}
