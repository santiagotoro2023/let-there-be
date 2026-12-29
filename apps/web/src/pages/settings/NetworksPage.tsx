import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { useLocale } from '../../i18n/format'
import { usePeople } from '../../sample/people'
import { Button, buttonClass, Card, cx, Dialog, Icon, Row, Section, Switch } from '../../ui'
import styles from './settings.module.css'

const checks = ['certificate', 'factors', 'proxy', 'backup'] as const
const extras = ['dangerous', 'administration', 'consoles'] as const

/** The three zones of docs/SECURITY.md section 2. */
export function NetworksPage() {
  const { t } = useTranslation()
  const [asking, setAsking] = useState(false)
  const without = usePeople().filter(({ factor, state }) => factor === 'none' && state === 'active')
  const names = new Intl.ListFormat(useLocale(), { type: 'conjunction' }).format(
    without.map(({ name }) => name),
  )

  return (
    <Stage width="settings" title={t('settings.pages.networks')} description={t('networks.text')}>
      <Section title={t('networks.now')}>
        <Card>
          <Row
            icon="home"
            title={t('networks.here', { address: '10.0.0.5', zone: t('networks.zones.home') })}
          />
        </Card>
      </Section>
      <Section title={t('networks.zonesTitle')} description={t('networks.zonesText')}>
        <Card>
          <Row
            title={t('networks.zones.home')}
            description={t('networks.homeText')}
            value={<span className={styles.code}>10.0.0.0/24</span>}
          />
          <Row
            title={t('networks.zones.vpn')}
            description={t('networks.vpnText')}
            value={<span className={styles.code}>10.8.0.0/24</span>}
          />
        </Card>
      </Section>
      <Section title={t('networks.zones.internet')} description={t('networks.internetText')}>
        <Card>
          <Row
            title={t('networks.allow')}
            description={t('networks.allowText')}
            end={
              <Switch
                label={t('networks.allow')}
                checked={false}
                onChange={() => {
                  setAsking(true)
                }}
              />
            }
          />
          <Row
            title={t('users.factor')}
            description={t('networks.factorText')}
            value={t('networks.always')}
          />
          {extras.map((extra) => (
            <Row
              key={extra}
              title={t(`networks.extras.${extra}`)}
              end={
                <Switch
                  label={t(`networks.extras.${extra}`)}
                  checked={false}
                  disabled
                  onChange={() => undefined}
                />
              }
            />
          ))}
        </Card>
      </Section>
      <Dialog
        open={asking}
        onClose={() => {
          setAsking(false)
        }}
        title={t('networks.askTitle')}
        description={t('networks.askText')}
        actions={
          <>
            <Button
              size="footer"
              onClick={() => {
                setAsking(false)
              }}
            >
              {t('ui.cancel')}
            </Button>
            <Button size="footer" look="primary" disabled>
              {t('networks.switchOn')}
            </Button>
          </>
        }
      >
        <ul className={styles.checks}>
          {checks.map((check) => {
            const open = check === 'factors' && without.length > 0
            return (
              <li key={check}>
                <span className={cx(styles.sign, open ? styles.open : styles.good)}>
                  <Icon name={open ? 'warning-diamond' : 'check'} size={16} />
                </span>
                <span>
                  {open
                    ? t('networks.factorsMissing', { names, count: without.length })
                    : t(`networks.checks.${check}`)}
                </span>
                {open && (
                  <Link
                    to="/settings/$page"
                    params={{ page: 'users' }}
                    className={buttonClass({ size: 'small' })}
                  >
                    {t('networks.showUsers')}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      </Dialog>
    </Stage>
  )
}
