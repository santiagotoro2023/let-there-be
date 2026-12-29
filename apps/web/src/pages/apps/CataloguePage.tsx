import { Link, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import type { Language } from '../../i18n'
import { catalogue, free } from '../../sample/catalogue'
import { useHouse } from '../../sample/house'
import { Button, buttonClass, Card, cx, Icon, Meter, Notice, Row, Section } from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { ConnectSheet } from './ConnectSheet'
import { InstallSheet } from './InstallSheet'
import styles from './apps.module.css'

/** What the pages of an app can do here, by level (docs/CATALOGUE.md). */
const abilities = ['open', 'watch', 'read', 'act'] as const
const able = { tile: 2, simple: 3, full: 4 }

/** One app of the catalogue: what it does, what it needs, one button. */
export function CataloguePage() {
  const { t, i18n } = useTranslation()
  const { id } = useParams({ from: '/app/add/$id' })
  const { apps } = useHouse()
  const [sheet, setSheet] = useState<'install' | 'connect'>()
  const entry = catalogue.find((one) => one.id === id)
  if (!entry) return <NotFoundPage />
  const { name, summary, needs, level, website } = entry
  const here = apps.some((app) => app.id === id)
  const enough = needs.memory <= free.memory
  const close = () => {
    setSheet(undefined)
  }
  return (
    <Stage
      title={name}
      description={summary[i18n.language as Language]}
      actions={
        here ? (
          <Link to="/a/$app" params={{ app: id }} className={buttonClass({ look: 'primary' })}>
            {t('apps.open', { name })}
          </Link>
        ) : (
          <>
            <Button
              look={entry.install ? 'secondary' : 'primary'}
              onClick={() => {
                setSheet('connect')
              }}
            >
              {t('apps.haveIt')}
            </Button>
            {entry.install && (
              <Button
                look="primary"
                icon="download"
                disabled={!enough}
                onClick={() => {
                  setSheet('install')
                }}
              >
                {t('apps.install')}
              </Button>
            )}
          </>
        )
      }
    >
      {entry.install && !enough && (
        <Notice
          title={t('apps.tooLittle', {
            name,
            needs: needs.memory,
            host: free.host,
            free: free.memory,
          })}
          text={t('apps.tooLittleText')}
        />
      )}
      {!entry.install && !here && (
        <Notice title={t('apps.notInstallable')} text={t('apps.notInstallableText', { name })} />
      )}
      {entry.install && (
        <Section title={t('apps.needs')} description={t('apps.needsText', { host: free.host })}>
          <Card>
            <div className={styles.needs}>
              <Meter
                label={t('home.memory')}
                value={needs.memory}
                max={free.memory}
                amount={t('apps.ofFree', { needs: needs.memory, free: free.memory, unit: 'GiB' })}
              />
              <Meter
                label={t('apps.disk')}
                value={needs.disk}
                max={free.disk}
                amount={t('apps.ofFree', { needs: needs.disk, free: free.disk, unit: 'GB' })}
              />
            </div>
          </Card>
        </Section>
      )}
      <Section title={t('apps.can')}>
        <Card>
          <ul className={styles.can}>
            {abilities.map((ability, index) => {
              const yes = index < able[level]
              return (
                <li key={ability}>
                  <span className={cx(styles.sign, yes && styles.yes)}>
                    <Icon name={yes ? 'check' : 'minus'} size={16} />
                  </span>
                  {t(`apps.${yes ? 'ability' : 'inability'}.${ability}`, { name })}
                </li>
              )
            })}
          </ul>
        </Card>
      </Section>
      <Section title={t('apps.about')}>
        <Card>
          <Row title={t('apps.category')} value={t(`category.${entry.category}`)} />
          <Row
            title={t('apps.website')}
            end={
              <a href={`https://${website}`} target="_blank" rel="noreferrer">
                {website}
              </a>
            }
          />
        </Card>
      </Section>
      {/* Mounted only while open, so that each time starts with fresh proposals. */}
      {sheet === 'install' && <InstallSheet entry={entry} onClose={close} />}
      <ConnectSheet open={sheet === 'connect'} onClose={close} entry={entry} />
    </Stage>
  )
}
