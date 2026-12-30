import type { ComponentProps, ReactNode } from 'react'
import styles from './Button.module.css'
import { cx } from './cx'
import { Icon, Spinner } from './Icon'
import type { IconName } from './icons'
import { useOffline } from './offline'
import { Tooltip } from './Tooltip'

/** `filled` has no border: for tab bars and directories. */
type Look = 'primary' | 'secondary' | 'filled' | 'quiet' | 'danger'

/** For router links that look like a button. `icon` if an icon comes first. */
export const buttonClass = ({
  look = 'secondary',
  size = 'normal',
  icon = false,
}: { look?: Look; size?: 'normal' | 'small'; icon?: boolean } = {}): string =>
  cx(
    styles.button,
    styles[look],
    size === 'small' && styles.small,
    icon && size !== 'small' && styles.withIcon,
  )

export interface ButtonProps extends ComponentProps<'button'> {
  look?: Look
  size?: 'normal' | 'small' | 'footer'
  icon?: IconName
  /** Shows a spinner over the hidden label and takes no clicks. */
  busy?: boolean
}

/** At most one primary button per page or dialog. `danger` only inside a confirmation. */
export function Button({
  look = 'secondary',
  size = 'normal',
  icon,
  busy = false,
  className,
  children,
  onClick,
  disabled = false,
  ...rest
}: ButtonProps) {
  const waits = useOffline() && (look === 'primary' || look === 'danger')
  const content = (
    <>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </>
  )
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || waits}
      className={cx(
        styles.button,
        styles[look],
        size !== 'normal' && styles[size],
        icon && size !== 'small' && styles.withIcon,
        busy && styles.busy,
        className,
      )}
      aria-busy={busy || undefined}
      // Stays in the tab order while busy, so that the keyboard does not lose its place.
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : onClick}
    >
      {busy ? (
        <>
          <span className={styles.hidden}>{content}</span>
          <span className={styles.spinner}>
            <Spinner />
          </span>
        </>
      ) : (
        content
      )}
    </button>
  )
}

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  icon: IconName
  /** What it does. Read out, and shown as tooltip. */
  label: string
  /** Shown instead of the label, if there is more to say than what it is called. */
  tip?: string | undefined
  keys?: readonly string[] | undefined
  /** `panel` is for the buttons beside the title of the list panel. */
  look?: 'secondary' | 'quiet' | 'panel'
  size?: 'normal' | 'small'
  badge?: ReactNode
}

export function IconButton({
  icon,
  label,
  tip,
  keys,
  look = 'quiet',
  size = 'normal',
  badge,
  className,
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip text={tip ?? label} {...(keys && { keys })}>
      <button
        type="button"
        aria-label={label}
        {...rest}
        className={cx(
          styles.button,
          styles[look],
          styles.iconButton,
          size === 'small' && styles.iconSmall,
          className,
        )}
      >
        <Icon name={icon} size={size === 'small' || look === 'panel' ? 16 : 20} />
        {badge}
      </button>
    </Tooltip>
  )
}
