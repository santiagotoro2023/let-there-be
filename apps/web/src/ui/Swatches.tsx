import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { cx } from './cx'
import styles from './Swatches.module.css'
import { Tooltip } from './Tooltip'

interface SwatchesProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly { value: string; label: string; color: string }[]
  /** Offers any colour. `value` is then a colour as #rrggbb. */
  own?: { label: string }
}

/** Round colours of which one is chosen. */
export function Swatches({ label, value, onChange, options, own }: SwatchesProps) {
  const isOwn = !options.some((option) => option.value === value)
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
              value={isOwn ? value : (options.find((o) => o.value === value)?.color ?? '#000000')}
              onChange={(event) => {
                onChange(event.target.value)
              }}
            />
          </label>
        </Tooltip>
      )}
    </div>
  )
}
