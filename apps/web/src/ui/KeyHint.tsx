import styles from './KeyHint.module.css'

/** Shows keys beside an action. The action itself tells screen readers about its shortcut. */
export function KeyHint({ keys }: { keys: readonly string[] }) {
  return (
    <span className={styles.keys} aria-hidden="true">
      {keys.map((key, place) => (
        // The same key twice is possible: G G.
        <kbd key={`${key} ${String(place)}`} className={styles.key}>
          {key}
        </kbd>
      ))}
    </span>
  )
}
