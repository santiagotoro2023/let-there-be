import styles from './Icon.module.css'
import { icons, type IconName } from './icons'

/** Pixelarticons at 20px, or 16px inside buttons and menus. The word beside it carries the meaning. */
export function Icon({ name, size = 20 }: { name: IconName; size?: 16 | 20 | 24 }) {
  const Glyph = icons[name]
  return (
    <Glyph
      className={styles.icon}
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    />
  )
}

export function Spinner() {
  return (
    <svg
      className={`${styles.icon ?? ''} ${styles.spinner ?? ''}`}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M8 2a6 6 0 1 1-6 6" />
    </svg>
  )
}
