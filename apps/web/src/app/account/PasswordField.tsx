import { adviceOn, leastLength } from '@let-there-be/shared'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox, TextField } from '../../ui'
import styles from './account.module.css'

/** A new password with an honest meter that says what would make it better. */
export function PasswordField({
  value,
  name,
  onChange,
}: {
  value: string
  /** Of the person. A password with it in it is easy to guess. */
  name: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  const id = useId()
  const advice = adviceOn(value, name)
  return (
    <>
      <div>
        <TextField
          label={t('signIn.password')}
          type={shown ? 'text' : 'password'}
          autoComplete="new-password"
          aria-describedby={id}
          value={value}
          onChange={(event) => {
            onChange(event.target.value)
          }}
        />
        <div className={styles.meter} data-level={value ? advice.level : undefined}>
          <span />
          <span />
          <span />
        </div>
        <p id={id} className={styles.text} role="status">
          {value
            ? t(`setup.account.advice.${advice.text}`, { count: leastLength - value.length })
            : t('setup.account.passwordHelp', { count: leastLength })}
        </p>
      </div>
      <Checkbox label={t('setup.account.show')} checked={shown} onChange={setShown} />
    </>
  )
}

export const isGoodPassword = (value: string, name: string): boolean =>
  adviceOn(value, name).level >= 2
