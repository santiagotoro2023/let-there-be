import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SampleChip } from '../../sample/SampleChip'
import { getPeople, signInAs, type Person } from '../../sample/people'
import { Button, TextField } from '../../ui'
import { BareWindow } from './BareWindow'
import styles from './setup.module.css'

export function SignInPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  /** Who has given name and password and still owes the code. */
  const [half, setHalf] = useState<Person>()
  const [error, setError] = useState<'wrong' | 'code'>()

  const enter = ({ id }: Person) => {
    signInAs(id)
    void navigate({ to: '/' })
  }
  const check = () => {
    // The prototype takes any password of somebody who exists.
    const person = getPeople().find(
      (one) => one.state === 'active' && one.name.toLowerCase() === name.trim().toLowerCase(),
    )
    if (!person || !password) setError('wrong')
    else if (person.factor === 'none') enter(person)
    else {
      setError(undefined)
      setHalf(person)
    }
  }
  const checkCode = () => {
    if (half && /^\d{6}$/.test(code.trim())) enter(half)
    else setError('code')
  }

  return (
    <BareWindow
      title={t('signIn.title')}
      foot={
        <footer className={styles.foot}>
          <SampleChip />
        </footer>
      }
    >
      <form
        className={styles.form}
        aria-labelledby="title"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (half) checkCode()
          else check()
        }}
      >
        <h1 id="title" className={styles.title}>
          {half ? t('signIn.codeTitle') : t('signIn.title')}
        </h1>
        {half ? (
          <>
            <TextField
              // The field appears because somebody pressed Enter: the next thing they type is the code.
              autoFocus
              label={t('signIn.code')}
              help={t('signIn.codeHelp')}
              code
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              error={error === 'code' ? t('signIn.codeWrong') : undefined}
              onChange={(event) => {
                setCode(event.target.value)
              }}
            />
            <div className={styles.buttons}>
              <Button
                onClick={() => {
                  setHalf(undefined)
                  setPassword('')
                }}
              >
                {t('setup.back')}
              </Button>
              <Button look="primary" type="submit">
                {t('signIn.enter')}
              </Button>
            </div>
          </>
        ) : (
          <>
            <Button
              look="primary"
              icon="key"
              onClick={() => {
                const owner = getPeople().find(({ role }) => role === 'owner')
                if (owner) enter(owner)
              }}
            >
              {t('signIn.passkey')}
            </Button>
            <p className={styles.or}>{t('signIn.or')}</p>
            <TextField
              label={t('signIn.name')}
              autoComplete="username"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
              }}
            />
            <TextField
              label={t('signIn.password')}
              type="password"
              autoComplete="current-password"
              value={password}
              error={error === 'wrong' ? t('signIn.wrong') : undefined}
              onChange={(event) => {
                setPassword(event.target.value)
              }}
            />
            <Button type="submit">{t('signIn.enter')}</Button>
          </>
        )}
      </form>
    </BareWindow>
  )
}
