import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { encodeQR } from 'qr'
import { brand } from '@let-there-be/shared'
import { setPreferences, usePreferences } from '../../app/preferences'
import { changePerson } from '../../sample/people'
import { changeSetup, useSetup } from '../../sample/setup'
import { Button, Checkbox, cx, Notice, TextField, toast } from '../../ui'
import { AccentChoice, BackgroundChoice, LookPresets } from '../settings/LookChoices'
import { Choices } from './Choices'
import { adviceOn, leastLength } from './passwordAdvice'
import styles from './setup.module.css'
import { SetupFrame } from './SetupFrame'

export function LanguageStep() {
  const { t } = useTranslation()
  const { language } = usePreferences()
  const { mode, reached } = useSetup()
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState(false)
  // Once it was right, nobody has to type it again.
  const asks = mode === 'first' && reached === 0
  return (
    <SetupFrame
      step="language"
      title={t('setup.language.title')}
      why={t('setup.language.why')}
      onNext={() => {
        const right = !asks || /^[a-z\d]{8}$/i.test(code.replaceAll(/[\s-]/g, ''))
        setWrong(!right)
        return right
      }}
    >
      <Choices
        two
        label={t('appearance.language')}
        value={language}
        onChange={(next) => {
          setPreferences({ language: next })
        }}
        options={[
          { value: 'en', title: 'English' },
          { value: 'de', title: 'Deutsch' },
        ]}
      />
      {asks && (
        <TextField
          label={t('setup.language.code')}
          help={t('setup.language.codeHelp')}
          code
          autoComplete="off"
          spellCheck={false}
          value={code}
          error={wrong ? t('setup.language.codeWrong') : undefined}
          onChange={(event) => {
            setCode(event.target.value)
            setWrong(false)
          }}
        />
      )}
    </SetupFrame>
  )
}

export function AccountStep() {
  const { t } = useTranslation()
  const { name: before, hasPassword, mode } = useSetup()
  const [name, setName] = useState(before)
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const advice = adviceOn(password, name)
  const kept = hasPassword && password === ''
  const id = useId()
  return (
    <SetupFrame
      step="account"
      title={t('setup.account.title')}
      why={t(mode === 'invited' ? 'setup.account.whyInvited' : 'setup.account.why')}
      disabled={!name.trim() || (!kept && advice.level < 2)}
      onNext={() => {
        changeSetup({ name: name.trim(), hasPassword: true })
        changePerson(mode === 'invited' ? 'anna' : 'marco', { name: name.trim() })
        return true
      }}
    >
      <TextField
        label={t('signIn.name')}
        autoComplete="username"
        value={name}
        onChange={(event) => {
          setName(event.target.value)
        }}
      />
      <div>
        <TextField
          label={t('signIn.password')}
          type={shown ? 'text' : 'password'}
          autoComplete="new-password"
          aria-describedby={id}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value)
          }}
        />
        <div className={styles.meter} data-level={password ? advice.level : undefined}>
          <span />
          <span />
          <span />
        </div>
        <p id={id} className={styles.text} role="status">
          {kept
            ? t('setup.account.kept')
            : password
              ? t(`setup.account.advice.${advice.text}`, { count: leastLength - password.length })
              : t('setup.account.passwordHelp', { count: leastLength })}
        </p>
      </div>
      <Checkbox label={t('setup.account.show')} checked={shown} onChange={setShown} />
    </SetupFrame>
  )
}

/** Made in the browser for the prototype. Nothing accepts them. */
const makeCodes = (): string[] =>
  Array.from({ length: 10 }, () =>
    [...crypto.getRandomValues(new Uint8Array(5))]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
      .replace(/^(.{5})/, '$1-'),
  )
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const makeKey = (): string =>
  [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => alphabet[byte % 32]).join('')

function AuthenticatorApp({ name, onRight }: { name: string; onRight: () => void }) {
  const { t } = useTranslation()
  const [key] = useState(makeKey)
  const [code, setCode] = useState('')
  const label = encodeURIComponent(`${brand.name}:${name}`)
  const address = `otpauth://totp/${label}?secret=${key}&issuer=${encodeURIComponent(brand.name)}`
  const picture = `data:image/svg+xml,${encodeURIComponent(encodeQR(address, 'svg', { border: 2 }))}`
  return (
    <div className={styles.app}>
      <img
        className={styles.qr}
        src={picture}
        alt={t('setup.factor.qr')}
        width={168}
        height={168}
      />
      <div className={styles.fields}>
        <TextField
          label={t('setup.factor.key')}
          help={t('setup.factor.keyHelp')}
          code
          readOnly
          value={key.replaceAll(/(.{4})(?=.)/g, '$1 ')}
        />
        <TextField
          label={t('signIn.code')}
          help={t('setup.factor.codeHelp')}
          code
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => {
            const { value } = event.target
            setCode(value)
            if (/^\d{6}$/.test(value.trim())) onRight()
          }}
        />
      </div>
    </div>
  )
}

function RecoveryCodes({ saved, onSaved }: { saved: boolean; onSaved: (on: boolean) => void }) {
  const { t } = useTranslation()
  const [codes] = useState(makeCodes)
  const text = codes.join('\n')
  return (
    <>
      <p className={styles.why}>{t('setup.factor.recovery')}</p>
      <ul className={styles.codes} aria-label={t('setup.factor.recoveryCodes')}>
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className={styles.inline}>
        <Button
          icon="copy"
          onClick={() => {
            navigator.clipboard.writeText(text).then(
              () => {
                toast.done(t('setup.factor.copied'))
              },
              () => {
                toast.failed(t('errors.notCopied'), t('errors.notCopiedText'))
              },
            )
          }}
        >
          {t('setup.factor.copy')}
        </Button>
        <Button
          icon="download"
          onClick={() => {
            const link = document.createElement('a')
            link.href = URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/plain' }))
            link.download = `${brand.id}-${t('setup.factor.file')}.txt`
            link.click()
            URL.revokeObjectURL(link.href)
          }}
        >
          {t('setup.factor.download')}
        </Button>
      </div>
      <Checkbox label={t('setup.factor.saved')} checked={saved} onChange={onSaved} />
    </>
  )
}

/** A passkey belongs to a name with HTTPS (docs/SECURITY.md section 3). */
const passkeysWork = (): boolean =>
  window.isSecureContext && !/^[\d.]+$|^\[/.test(window.location.hostname)

export function FactorStep() {
  const { t } = useTranslation()
  const { mode, factor, name } = useSetup()
  const possible = passkeysWork()
  const [way, setWay] = useState<'passkey' | 'code'>(factor ?? (possible ? 'passkey' : 'code'))
  const [proven, setProven] = useState(Boolean(factor))
  const [saved, setSaved] = useState(Boolean(factor))
  const invited = mode === 'invited'
  return (
    <SetupFrame
      step="factor"
      title={t('setup.factor.title')}
      why={t('setup.factor.why')}
      skip={invited && !proven}
      {...(way === 'passkey' && !proven
        ? { next: t('setup.factor.makePasskey') }
        : { disabled: !proven || !saved })}
      onNext={() => {
        if (!proven) {
          setProven(true)
          return false
        }
        changeSetup({ factor: way })
        return true
      }}
    >
      {proven ? (
        <>
          <Notice title={t(`setup.factor.done.${way}`)} text={t('setup.factor.doneText')} />
          {!factor && <RecoveryCodes saved={saved} onSaved={setSaved} />}
        </>
      ) : (
        <>
          <Choices
            label={t('setup.factor.title')}
            value={way}
            onChange={setWay}
            options={[
              {
                value: 'passkey',
                title: t('setup.factor.passkey'),
                text: possible ? t('setup.factor.passkeyText') : t('setup.factor.noPasskey'),
                disabled: !possible,
              },
              { value: 'code', title: t('setup.factor.app'), text: t('setup.factor.appText') },
            ]}
          />
          {way === 'code' && (
            <AuthenticatorApp
              name={name}
              onRight={() => {
                setProven(true)
              }}
            />
          )}
          {invited && <p className={styles.text}>{t('setup.factor.without')}</p>}
        </>
      )}
    </SetupFrame>
  )
}

export function LookStep() {
  const { t } = useTranslation()
  return (
    <SetupFrame step="look" title={t('setup.look.title')} why={t('setup.look.why')} skip>
      <LookPresets />
      <div className={cx(styles.fields, styles.looks)}>
        <h2 className={styles.name}>{t('appearance.accent')}</h2>
        <AccentChoice />
        <h2 className={styles.name}>{t('appearance.background')}</h2>
        <BackgroundChoice />
      </div>
    </SetupFrame>
  )
}
