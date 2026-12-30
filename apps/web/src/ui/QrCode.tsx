import { encodeQR } from 'qr'
import styles from './QrCode.module.css'

/** Drawn into the page: the rules of docs/SECURITY.md section 9 allow no pictures out of text. */
export function QrCode({
  text,
  label,
  size = 168,
}: {
  text: string
  label: string
  size?: number
}) {
  const rows = encodeQR(text, 'raw', { border: 2 })
  const path = rows
    .flatMap((row, y) =>
      row.flatMap((dark, x) => (dark ? `M${String(x)} ${String(y)}h1v1h-1z` : [])),
    )
    .join('')
  const width = String(rows.length)
  return (
    <svg
      className={styles.qr}
      viewBox={`0 0 ${width} ${width}`}
      width={size}
      height={size}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <path d={path} />
    </svg>
  )
}
