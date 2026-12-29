import { useNavigate, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { NotFoundPage } from '../../pages/errors/ErrorPages'
import { configOf, propose, useSites } from '../../sample/sites'
import {
  Button,
  Card,
  CodeEditor,
  Icon,
  IconButton,
  Menu,
  Row,
  Section,
  TabPanel,
  Tabs,
} from '../../ui'
import { SitesPanel, SiteState } from './SitesPanel'
import { SiteSheet } from './SiteSheet'
import { useOneChange } from './useOneChange'

export function SitePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { site: id } = useParams({ strict: false })
  const site = useSites().find((one) => one.id === id)
  const [tab, setTab] = useState<'overview' | 'configuration'>('overview')
  const begin = useOneChange()
  const [editing, setEditing] = useState(false)
  if (!site) return <NotFoundPage />
  const show = () => void navigate({ to: '/a/$app/change', params: { app: 'nginx' } })
  const { scheme, host, port, inside, upload, websocket, certificate, enabled } = site
  const target = `${scheme}://${host}:${String(port)}`
  return (
    <>
      <SitesPanel />
      <Stage
        title={site.id}
        description={t('sites.leadsTo', { target })}
        actions={
          <>
            <Button
              icon="pencil"
              onClick={() => {
                begin(() => {
                  setEditing(true)
                })
              }}
            >
              {t('machines.changeHardware')}
            </Button>
            <Menu
              trigger={
                <IconButton
                  icon="more-horizontal"
                  look="secondary"
                  label={t('ui.actionsFor', { name: site.id })}
                />
              }
              groups={[
                {
                  entries: [
                    {
                      label: t('sites.open'),
                      icon: 'external-link',
                      onSelect: () => {
                        window.open(`https://${site.id}`, '_blank', 'noreferrer')
                      },
                    },
                    {
                      label: enabled ? t('sites.disable') : t('sites.enable'),
                      icon: 'power',
                      onSelect: () => {
                        begin(() => {
                          propose(site.id, site, { ...site, enabled: !enabled })
                          show()
                        })
                      },
                    },
                  ],
                },
                {
                  entries: [
                    {
                      label: t('machines.delete'),
                      icon: 'trash',
                      destructive: true,
                      onSelect: () => {
                        begin(() => {
                          propose(site.id, site, undefined)
                          show()
                        })
                      },
                    },
                  ],
                },
              ]}
            />
          </>
        }
      >
        <Tabs
          label={site.id}
          value={tab}
          onChange={setTab}
          tabs={(['overview', 'configuration'] as const).map((value) => ({
            value,
            label: t(`sites.tabs.${value}`),
          }))}
        >
          <TabPanel value="overview">
            <Section title={t('sites.connection')}>
              <Card>
                <Row title={t('apps.state')} end={<SiteState site={site} />} />
                <Row title={t('sites.target')} value={target} />
                <Row title={t('sites.inside')} value={inside ? t('sites.yes') : t('sites.no')} />
              </Card>
            </Section>
            <Section title={t('appSettings.certificate')}>
              <Card>
                <Row
                  title={t('sites.expires')}
                  description={t('sites.renews')}
                  value={t('sites.daysLeft', { count: certificate })}
                />
              </Card>
            </Section>
            <Section title={t('machines.details')}>
              <Card>
                <Row title={t('sites.upload')} value={`${String(upload)} MB`} />
                <Row title="WebSocket" value={websocket ? t('sites.yes') : t('sites.no')} />
              </Card>
            </Section>
          </TabPanel>
          <TabPanel value="configuration">
            <Section
              title={`let-there-be-${site.id}.conf`}
              description={t('sites.configurationText')}
              action={<Icon name="lock" size={16} />}
            >
              <CodeEditor
                key={configOf(site)}
                label={t('sites.tabs.configuration')}
                language="nginx"
                readOnly
                value={configOf(site)}
                height={520}
              />
            </Section>
          </TabPanel>
        </Tabs>
        {editing && (
          <SiteSheet
            site={site}
            onClose={() => {
              setEditing(false)
            }}
            onProposed={show}
          />
        )}
      </Stage>
    </>
  )
}
