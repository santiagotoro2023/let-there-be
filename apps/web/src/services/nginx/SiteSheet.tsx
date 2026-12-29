import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { propose, useSites, type Site } from '../../sample/sites'
import { Button, Disclosure, NumberField, Row, Segmented, Sheet, Switch, TextField } from '../../ui'
import styles from './nginx.module.css'

interface SiteSheetProps {
  /** Without one: a new site. */
  site?: Site
  /** What somebody typed before, after NGINX refused it. */
  draft?: Site
  onClose: () => void
  onProposed: () => void
}

const fresh: Site = {
  id: '',
  scheme: 'http',
  host: '',
  port: 80,
  websocket: true,
  upload: 100,
  inside: true,
  enabled: true,
  certificate: 90,
}

export function SiteSheet({ site, draft: typed, onClose, onProposed }: SiteSheetProps) {
  const { t } = useTranslation()
  const sites = useSites()
  const [draft, setDraft] = useState(typed ?? site ?? fresh)
  const set = (change: Partial<Site>) => {
    setDraft((now) => ({ ...now, ...change }))
  }
  const taken = !site && sites.some(({ id }) => id === draft.id.trim())
  const same = site && JSON.stringify(site) === JSON.stringify(draft)
  return (
    <Sheet
      open
      onClose={onClose}
      title={site ? t('sites.changeName', { name: site.id }) : t('sites.add')}
      description={t('sites.sheetText')}
      actions={
        <>
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            disabled={!draft.id.trim() || !draft.host.trim() || taken || Boolean(same)}
            onClick={() => {
              const next = { ...draft, id: draft.id.trim(), host: draft.host.trim() }
              propose(next.id, site, next)
              onClose()
              onProposed()
            }}
          >
            {t('sites.showChange')}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        <TextField
          label={t('sites.name')}
          code
          placeholder="wiki.example.ch"
          readOnly={Boolean(site)}
          value={draft.id}
          error={taken ? t('sites.taken') : undefined}
          onChange={(event) => {
            set({ id: event.target.value })
          }}
        />
        <Segmented
          label={t('sites.scheme')}
          value={draft.scheme}
          onChange={(scheme) => {
            set({ scheme })
          }}
          options={[
            { value: 'http', label: 'http' },
            { value: 'https', label: 'https' },
          ]}
        />
        <div className={styles.target}>
          <TextField
            label={t('sites.target')}
            help={t('sites.targetHelp')}
            code
            placeholder="10.0.0.20"
            value={draft.host}
            onChange={(event) => {
              set({ host: event.target.value })
            }}
          />
          <NumberField
            label={t('sites.port')}
            value={draft.port}
            onChange={(port) => {
              set({ port: port ?? 80 })
            }}
            min={1}
            max={65535}
            format={{ useGrouping: false }}
          />
        </div>
        <Row
          title={t('sites.inside')}
          description={t('sites.insideText')}
          end={
            <Switch
              label={t('sites.inside')}
              checked={draft.inside}
              onChange={(inside) => {
                set({ inside })
              }}
            />
          }
        />
        <Disclosure label={t('ui.advanced')}>
          <div className={styles.fields}>
            <NumberField
              label={t('sites.upload')}
              unit="MB"
              value={draft.upload}
              onChange={(upload) => {
                set({ upload: upload ?? 100 })
              }}
              min={1}
              max={100_000}
            />
            <Row
              title="WebSocket"
              description={t('sites.websocketText')}
              end={
                <Switch
                  label="WebSocket"
                  checked={draft.websocket}
                  onChange={(websocket) => {
                    set({ websocket })
                  }}
                />
              }
            />
          </div>
        </Disclosure>
      </div>
    </Sheet>
  )
}
