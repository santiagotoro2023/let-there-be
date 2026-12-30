import { tuning, type LanguageModelDetails, type Limits, type Tuning } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../../i18n/format'
import { NumberField, Row, Select, TextArea } from '../../ui'
import { stopsAsText, stopsFromText } from './draft'
import styles from './ollama.module.css'

type Parameters = LanguageModelDetails['parameters']

const all = Object.keys(tuning) as Tuning[]
const common = all.filter((id) => 'isCommon' in tuning[id])
const others = all.filter((id) => !('isCommon' in tuning[id]))
const defaultOf = (id: Tuning): number | undefined => {
  const limits: Limits = tuning[id]
  return limits.default
}

interface RowsProps {
  value: Parameters
  /** What it goes back to: what the model brings along. Empty where Ollama's own default counts. */
  standard: Parameters
  onChange: (value: Parameters) => void
  disabled: boolean
}

/** The settings of a model, each with a sentence and its default. */
export function ParameterRows({
  part,
  value,
  standard,
  onChange,
  disabled,
}: RowsProps & { part: 'common' | 'advanced' }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 })
  const set = <Name extends keyof Parameters>(name: Name, next: Parameters[Name]) => {
    onChange({ ...value, [name]: next })
  }
  const changed = (name: keyof Parameters) =>
    JSON.stringify(value[name]) === JSON.stringify(standard[name]) || disabled
      ? undefined
      : {
          label: t('ui.standard'),
          onReset: () => {
            set(name, standard[name])
          },
        }
  const standardText = (id: Tuning) => {
    const usual = standard[id] ?? defaultOf(id)
    return usual === undefined
      ? t('tuning.byItself')
      : t('tuning.standard', { value: number.format(usual) })
  }
  return (
    <>
      {(part === 'common' ? common : others).map((id) => (
        <Row
          key={id}
          title={t(`tuning.${id}.name`)}
          description={`${t(`tuning.${id}.text`)} ${standardText(id)}`}
          changed={changed(id)}
          end={
            <NumberField
              label={t(`tuning.${id}.name`)}
              hideLabel
              value={value[id] ?? defaultOf(id) ?? null}
              placeholder={t('ui.automatic')}
              onChange={(next) => {
                set(id, next ?? undefined)
              }}
              min={tuning[id].min}
              max={tuning[id].max}
              step={tuning[id].step}
              format={{ maximumFractionDigits: 3 }}
              disabled={disabled}
            />
          }
        />
      ))}
      {part === 'advanced' && (
        <Row
          title={t('tuning.use_mmap.name')}
          description={`${t('tuning.use_mmap.text')} ${t('tuning.byItself')}`}
          changed={changed('use_mmap')}
          end={
            <Select
              label={t('tuning.use_mmap.name')}
              hideLabel
              disabled={disabled}
              value={value.use_mmap === undefined ? 'auto' : value.use_mmap ? 'on' : 'off'}
              options={(['auto', 'on', 'off'] as const).map((one) => ({
                value: one,
                label: t(`tuning.choices.${one}`),
              }))}
              onChange={(next) => {
                set('use_mmap', next === 'auto' ? undefined : next === 'on')
              }}
            />
          }
        />
      )}
      {part === 'common' && (
        <div className={styles.fields}>
          <TextArea
            // Not while somebody types, but when it goes back to the default.
            key={JSON.stringify(value.stop)}
            label={t('tuning.stop.name')}
            help={t('tuning.stop.text')}
            code
            rows={3}
            spellCheck={false}
            disabled={disabled}
            defaultValue={stopsAsText(value.stop ?? [])}
            onBlur={(event) => {
              const stops = stopsFromText(event.target.value)
              // None at all is something to say if the model brings some along.
              set('stop', stops.length > 0 || standard.stop ? stops : undefined)
            }}
          />
        </div>
      )}
    </>
  )
}
