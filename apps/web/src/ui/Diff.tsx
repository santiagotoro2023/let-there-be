import { useTranslation } from 'react-i18next'
import { cx } from './cx'
import styles from './Diff.module.css'
import { diffLines, type DiffLine } from './diffLines'

/** Unchanged lines that stay visible around a change. */
const around = 3

/** Leaves out long unchanged stretches. Undefined stands for such a gap. */
function shorten(lines: readonly DiffLine[]): (DiffLine | undefined)[] {
  const near = lines.map((_, index) =>
    lines
      .slice(Math.max(0, index - around), index + around + 1)
      .some(({ kind }) => kind !== 'same'),
  )
  return lines.flatMap((line, index) => {
    if (near[index]) return [line]
    return index === 0 || near[index - 1] ? [undefined] : []
  })
}

const signs = { same: ' ', added: '+', removed: '-' }

/** What a change does to a text. A sign stands at each line, so colour is never alone. */
export function Diff({ label, before, after }: { label: string; before: string; after: string }) {
  const { t } = useTranslation()
  return (
    <div className={styles.diff} role="region" aria-label={label} tabIndex={0}>
      <table className={styles.lines}>
        <tbody>
          {shorten(diffLines(before, after)).map((line, index) =>
            line ? (
              <tr
                key={`${String(line.before)} ${String(line.after)}`}
                className={cx(line.kind !== 'same' && styles[line.kind])}
              >
                <td className={styles.number}>{line.before}</td>
                <td className={styles.number}>{line.after}</td>
                <td className={styles.sign}>
                  <span aria-hidden="true">{signs[line.kind]}</span>
                  {line.kind !== 'same' && (
                    <span className="visuallyHidden">{t(`ui.diff.${line.kind}`)}</span>
                  )}
                </td>
                <td className={styles.text}>{line.text}</td>
              </tr>
            ) : (
              <tr key={`gap ${String(index)}`} className={styles.gap}>
                <td colSpan={4}>{t('ui.diff.unchanged')}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  )
}
