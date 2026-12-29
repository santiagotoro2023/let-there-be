import { useState, type ReactNode } from 'react'
import styles from './Composer.module.css'
import { Icon } from './Icon'

interface ComposerProps {
  /** An example of what can be asked. */
  placeholder: string
  /** Read out for the field. */
  label: string
  sendLabel: string
  onSend: (text: string) => void
  /** While an answer is being written: the same button stops it. */
  stop?: { label: string; onStop: () => void }
  /** Left of the text, for example "Attach". */
  start?: ReactNode
  /** Between text and send button, for example the model. */
  end?: ReactNode
}

/** Chat input. Enter sends, Shift Enter makes a new line. */
export function Composer(props: ComposerProps) {
  const { placeholder, label, sendLabel, onSend, stop, start, end } = props
  const [text, setText] = useState('')
  const send = () => {
    const message = text.trim()
    if (!message || stop) return
    onSend(message)
    setText('')
  }
  return (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
    >
      {start && <div className={styles.side}>{start}</div>}
      <textarea
        className={styles.input}
        rows={1}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
        }}
        onKeyDown={(event) => {
          // While an input method composes a character, Enter belongs to it.
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
          event.preventDefault()
          send()
        }}
      />
      <div className={styles.side}>
        {end}
        {stop ? (
          <button
            type="button"
            className={styles.send}
            aria-label={stop.label}
            onClick={stop.onStop}
          >
            <Icon name="stop" />
          </button>
        ) : (
          <button
            type="submit"
            className={styles.send}
            aria-label={sendLabel}
            disabled={!text.trim()}
          >
            <Icon name="arrow-up" />
          </button>
        )}
      </div>
    </form>
  )
}
