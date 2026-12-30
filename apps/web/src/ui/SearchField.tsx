import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from './Button'
import { cx } from './cx'
import field from './Field.module.css'
import { Icon } from './Icon'
import { KeyHint } from './KeyHint'
import { useSearchKeys } from './searchKeys'
import styles from './SearchField.module.css'

export interface SearchFieldProps {
  /** What can be searched here. Also its placeholder. */
  label: string
  value: string
  /** Called 150 ms after typing, and at once when cleared. */
  onSearch: (value: string) => void
  keys?: readonly string[]
}

export function SearchField({ label, value, onSearch, keys: given }: SearchFieldProps) {
  const { t } = useTranslation()
  const usual = useSearchKeys()
  const keys = given ?? usual
  const input = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState(value)
  const [known, setKnown] = useState(value)
  // The page can change the search too, for example with "Clear filters".
  if (known !== value) {
    setKnown(value)
    setTyped(value)
  }

  useEffect(() => {
    if (typed === value) return
    const waiting = window.setTimeout(() => {
      onSearch(typed)
    }, 150)
    return () => {
      window.clearTimeout(waiting)
    }
  }, [typed, value, onSearch])

  const clear = () => {
    setTyped('')
    onSearch('')
  }

  return (
    <div className={field.box} role="search" aria-label={label}>
      <span className={field.icon}>
        <Icon name="search" />
      </span>
      <input
        ref={input}
        type="search"
        className={cx(field.input, styles.quiet)}
        aria-label={label}
        placeholder={label}
        aria-keyshortcuts={keys.join('+') || undefined}
        data-page-search=""
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          if (typed) clear()
          else input.current?.blur()
        }}
      />
      {typed ? (
        <IconButton
          className={styles.clear}
          icon="close"
          size="small"
          label={t('ui.clearSearch')}
          onClick={() => {
            clear()
            input.current?.focus()
          }}
        />
      ) : (
        <KeyHint keys={keys} />
      )}
    </div>
  )
}
