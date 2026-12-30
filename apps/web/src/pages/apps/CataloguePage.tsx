import type { CatalogueEntry } from '@let-there-be/shared'
import { Link, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { shortAddress, useApps } from '../../app/apps'
import { Loaded } from '../../app/Loaded'
import { Stage } from '../../app/shell'
import type { Language } from '../../i18n'
import { useCatalogue } from '../../server/queries'
import { Button, buttonClass, Card, Notice, Row, Section } from '../../ui'
import { NotFoundPage } from '../errors/ErrorPages'
import { Abilities } from './Abilities'
import { ConnectSheet } from './ConnectSheet'

/** One app of the catalogue: what it does, and one button. */
export function CataloguePage() {
  const { id } = useParams({ from: '/app/add/$id' })
  return (
    <Loaded from={useCatalogue()}>
      {({ apps }) => {
        const entry = apps.find((one) => one.id === id)
        return entry ? <EntryPage key={id} entry={entry} /> : <NotFoundPage />
      }}
    </Loaded>
  )
}

function EntryPage({ entry }: { entry: CatalogueEntry }) {
  const { t, i18n } = useTranslation()
  const { apps } = useApps()
  const [connecting, setConnecting] = useState(false)
  const { name, summary, level, website, category } = entry
  // They introduce themselves. Typing an address and a key is the longer way, and part of it.
  const guide =
    entry.id === 'proxmox' ? 'hostGuide' : entry.id === 'wireguard' ? 'vpnGuide' : undefined
  const here = apps.find((app) => app.entry === entry.id)
  return (
    <Stage
      title={name}
      description={summary[i18n.language as Language]}
      actions={
        <>
          {guide ? (
            <Link
              to={guide === 'hostGuide' ? '/guide/proxmox/$step' : '/guide/wireguard/$step'}
              params={{ step: guide === 'hostGuide' ? 'rights' : 'where' }}
              className={buttonClass({ look: here ? 'secondary' : 'primary' })}
            >
              {here
                ? t('apps.another')
                : t(guide === 'hostGuide' ? 'hostGuide.begin' : 'vpnGuide.begin')}
            </Link>
          ) : (
            <Button
              look={here ? 'secondary' : 'primary'}
              onClick={() => {
                setConnecting(true)
              }}
            >
              {t(here ? 'apps.another' : 'apps.haveIt')}
            </Button>
          )}
          {here && (
            <Link
              to="/a/$app"
              params={{ app: here.id }}
              className={buttonClass({ look: 'primary' })}
            >
              {t('apps.open', { name: here.name })}
            </Link>
          )}
        </>
      }
    >
      {!here && !guide && (
        <Notice title={t('apps.notInstallable')} text={t('apps.notInstallableText', { name })} />
      )}
      <Section title={t('apps.can')}>
        <Card>
          <Abilities name={name} level={level} />
        </Card>
      </Section>
      <Section title={t('apps.about')}>
        <Card>
          <Row title={t('apps.category')} value={t(`category.${category}`)} />
          <Row
            title={t('apps.website')}
            end={
              <a href={website} target="_blank" rel="noopener noreferrer">
                {shortAddress(website)}
              </a>
            }
          />
        </Card>
      </Section>
      {connecting && (
        <ConnectSheet
          entry={entry}
          onClose={() => {
            setConnecting(false)
          }}
        />
      )}
    </Stage>
  )
}
