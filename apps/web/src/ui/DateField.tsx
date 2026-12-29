import { Field as Base } from '@base-ui/react/field'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/format'
import { readDate, writeDate } from './dateText'
import { Field } from './Field'
import styles from './Field.module.css'
import { Icon } from './Icon'

/**
 * A date in the format of the chosen language. The browser's own field follows the language of the
 * browser instead, so only its calendar is used.
 */
export function DateField({
  label,
  value,
  onSave,
}: {
  label: string
  /** "2026-12-21" */
  value: string
  /** When the field is left or a day is chosen. */
  onSave: (value: string) => void
}) {
  const { t } = useTranslation()
  const locale = useLocale()
  const written = writeDate(locale, value)
  const [draft, setDraft] = useState<string>()
  const [wrong, setWrong] = useState(false)
  const calendar = useRef<HTMLInputElement>(null)
  return (
    <Field
      label={label}
      error={wrong ? t('ui.dateWrong', { example: writeDate(locale, '2026-12-31') }) : undefined}
    >
      <div className={styles.box}>
        <Base.Control
          className={styles.input}
          // Ctrl Z belongs to the text while it is not saved.
          data-unsaved={(draft !== undefined && draft !== written) || undefined}
          value={draft ?? written}
          onChange={(event) => {
            setDraft(event.target.value)
            setWrong(false)
          }}
          onBlur={() => {
            if (draft === undefined) return
            const date = readDate(draft)
            setWrong(!date)
            if (!date) return
            setDraft(undefined)
            if (date !== value) onSave(date)
          }}
        />
        <button
          type="button"
          className={styles.step}
          aria-label={t('ui.calendar')}
          onClick={() => {
            calendar.current?.showPicker()
          }}
        >
          <Icon name="calendar" size={16} />
        </button>
        <input
          ref={calendar}
          type="date"
          className={styles.calendar}
          tabIndex={-1}
          aria-hidden="true"
          value={value}
          onChange={({ target }) => {
            if (!target.value) return
            setDraft(undefined)
            setWrong(false)
            onSave(target.value)
          }}
        />
      </div>
    </Field>
  )
}
