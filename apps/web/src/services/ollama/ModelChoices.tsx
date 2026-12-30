import type { App, SuggestedModel } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sizeIn, useLocale } from '../../i18n/format'
import { Button, Card, Icon, IconButton, Row, Section } from '../../ui'
import { knownModels, type KnownModel } from './catalogue'
import styles from './ollama.module.css'

interface Picking {
  /** Those that are on the machine already. */
  here: readonly string[]
  /** The one that is being asked for. */
  busy: string | undefined
  onPick: (name: string) => void
}

/** What speaks for a model and what against it. */
export function ProsAndCons({ id }: Pick<KnownModel, 'id'>) {
  const { t } = useTranslation()
  return (
    <ul className={styles.sides}>
      {(['good', 'bad'] as const).map((side) => (
        <li key={side} className={styles.side}>
          <Icon name={side === 'good' ? 'plus' : 'minus'} size={16} />
          <span>
            <span className="visuallyHidden">{t(`models.known.${side}`)} </span>
            {t(`models.known.all.${id}.${side}`)}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Fetch({ name, here, busy, onPick }: Picking & { name: string }) {
  const { t } = useTranslation()
  if (here.includes(name)) return null
  return (
    <Button
      size="small"
      busy={busy === name}
      disabled={busy !== undefined && busy !== name}
      aria-label={t('models.known.download', { name })}
      onClick={() => {
        onPick(name)
      }}
    >
      {t('models.downloadDo')}
    </Button>
  )
}

function Choice({ model, ...picking }: Picking & { model: KnownModel }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const [isOpen, setOpen] = useState(false)
  const { id, name, size } = model
  return (
    <div>
      <Row
        title={name}
        description={t(`models.known.all.${id}.for`)}
        value={picking.here.includes(name) ? t('models.here') : sizeIn(locale, size)}
        end={
          <>
            <IconButton
              icon="circle-info"
              size="small"
              label={t('models.known.about', { name })}
              aria-expanded={isOpen}
              onClick={() => {
                setOpen(!isOpen)
              }}
            />
            <Fetch name={name} {...picking} />
          </>
        }
      />
      {isOpen && <ProsAndCons id={id} />}
    </div>
  )
}

/** Models to choose from, by what they need, with what is good and bad about each. */
export function ModelChoices({
  app,
  suggested,
  ...picking
}: Picking & { app: App; suggested: readonly SuggestedModel[] }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const groups = knownModels(app).filter(({ models }) => models.length > 0)
  const known = groups.flatMap(({ models }) => models.map(({ name }) => name))
  // Those without a size run at ollama.com and are not fetched.
  const others = suggested.filter(({ name, memory }) => memory !== null && !known.includes(name))
  return (
    <>
      {groups.map(({ group, models }) => (
        <Section
          key={group}
          title={t(`models.known.groups.${group}`)}
          description={t(`models.known.groupTexts.${group}`)}
        >
          <Card>
            {models.map((model) => (
              <Choice key={model.id} model={model} {...picking} />
            ))}
          </Card>
        </Section>
      ))}
      {others.length > 0 && (
        <Section title={t('models.suggested')} description={t('models.suggestedText')}>
          <Card>
            {others.map(({ name, description, memory }) => (
              <Row
                key={name}
                title={name}
                // In Ollama's own words, which are English.
                description={<span lang="en">{description}</span>}
                value={
                  picking.here.includes(name)
                    ? t('models.here')
                    : t('models.needs', { size: sizeIn(locale, memory ?? 0) })
                }
                end={<Fetch name={name} {...picking} />}
              />
            ))}
          </Card>
        </Section>
      )}
    </>
  )
}
