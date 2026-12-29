import { Link, Navigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { apply, configOf, forget, useChange } from '../../sample/sites'
import { Button, buttonClass, Card, cx, Diff, Icon, Section, Spinner } from '../../ui'
import { SitesPanel } from './SitesPanel'
import { SiteSheet } from './SiteSheet'
import styles from './nginx.module.css'

/** From the difference to the end on one page: look, test, apply, keep. */
export function ChangePage() {
  const { t } = useTranslation()
  const change = useChange()
  const [correcting, setCorrecting] = useState(false)
  if (!change) return <Navigate to="/a/$app" params={{ app: 'nginx' }} replace />
  const { id, before, after, phase, line } = change
  const file = `let-there-be-${id}.conf`
  const over = phase === 'kept' || phase === 'rolledBack'
  const back = phase !== 'applying' && (
    <Link
      to="/a/$app"
      params={{ app: 'nginx' }}
      className={buttonClass()}
      {...(phase !== 'countdown' && { onClick: forget })}
    >
      {over || phase === 'countdown' ? t('sites.allSites') : t('ui.cancel')}
    </Link>
  )
  return (
    <>
      <SitesPanel />
      <Stage
        title={t(`sites.phases.${phase}`)}
        description={t(`sites.phaseTexts.${phase}`)}
        actions={
          <>
            {back}
            {phase === 'refused' && after && (
              <Button
                look="primary"
                icon="pencil"
                onClick={() => {
                  setCorrecting(true)
                }}
              >
                {t('sites.correct')}
              </Button>
            )}
            {!over && phase !== 'countdown' && phase !== 'refused' && (
              <Button
                look="primary"
                disabled={phase === 'testing'}
                busy={phase === 'applying'}
                onClick={apply}
              >
                {t('sites.apply')}
              </Button>
            )}
          </>
        }
      >
        <Section
          title={file}
          description={t(`sites.does.${!before ? 'adds' : after ? 'changes' : 'deletes'}`)}
        >
          <Diff label={t('sites.difference')} before={configOf(before)} after={configOf(after)} />
        </Section>
        <Section title={t('sites.test')}>
          <Card>
            <div className={styles.result} role="status">
              {phase === 'testing' ? (
                <>
                  <Spinner />
                  {t('sites.testing')}
                </>
              ) : phase === 'refused' ? (
                <>
                  <span className={cx(styles.sign, styles.bad)}>
                    <Icon name="warning-diamond" size={16} />
                  </span>
                  <span>
                    {t('sites.hostUnknown', { host: after?.host ?? '' })}
                    <code className={styles.output}>
                      {`host not found in upstream "${after?.host ?? ''}" in /etc/nginx/conf.d/${file}:${String(line)}`}
                    </code>
                  </span>
                </>
              ) : (
                <>
                  <span className={cx(styles.sign, styles.good)}>
                    <Icon name="check" size={16} />
                  </span>
                  {t('sites.testOk')}
                </>
              )}
            </div>
          </Card>
        </Section>
        {correcting && after && (
          <SiteSheet
            {...(before && { site: before })}
            draft={after}
            onClose={() => {
              setCorrecting(false)
            }}
            onProposed={() => {
              setCorrecting(false)
            }}
          />
        )}
      </Stage>
    </>
  )
}
