import { useEffect, useRef, useState, type ReactNode } from 'react'
import styles from './Composer.module.css'
import { Icon } from './Icon'

interface ComposerProps {
  /** An example of what can be asked. */
  placeholder: string
  /** Read out for the field. */
  label: string
  sendLabel: string
  /** Says whether it arrived. If not, the text comes back. */
  onSend: (text: string) => Promise<boolean>
  /** Under this name an unfinished text is kept while somebody looks at another page. */
  draft: string
  /** Nothing can be sent now, for example because no model is chosen. */
  disabled?: boolean
  /** While an answer is being written: the same button stops it. */
  stop?: { label: string; onStop: () => void }
  /** Left of the text, for example "Attach". */
  start?: ReactNode
  /** Between text and send button, for example the model. */
  end?: ReactNode
}

/** Unfinished texts. A reload forgets them. */
const drafts = new Map<string, string>()

/** Chat input. Enter sends, Shift Enter makes a new line. */
export function Composer(props: ComposerProps) {
  const { placeholder, label, sendLabel, onSend, draft, disabled, stop, start, end } = props
  const [text, setText] = useState(() => drafts.get(draft) ?? '')
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    field.current?.focus()
  }, [])
  const type = (next: string) => {
    setText(next)
    if (next) drafts.set(draft, next)
    else drafts.delete(draft)
  }
  const send = () => {
    const message = text.trim()
    if (!message || stop || disabled) return
    type('')
    void onSend(message).then((arrived) => {
      if (!arrived) type(text)
    })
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
        ref={field}
        className={styles.input}
        rows={1}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={(event) => {
          type(event.target.value)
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
            disabled={!text.trim() || disabled}
          >
            <Icon name="arrow-up" />
          </button>
        )}
      </div>
    </form>
  )
}
