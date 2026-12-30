import type { App } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buttonClass, Card, Notice, Row, SearchField, Section } from '../../ui'
import styles from './ollama.module.css'
import { serverSettings, type ServerGroup } from './serverSettings'

const guide = 'https://docs.ollama.com/faq#how-do-i-configure-ollama-server'
const groups = Object.keys(serverSettings) as ServerGroup[]

/** All settings of the server. Ollama lets nobody read or change them from outside, and that is said. */
export function ServerTab({ app: { name } }: { app: App }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const wanted = search.trim().toLowerCase()
  const found = groups.flatMap((group) => {
    const rows = serverSettings[group]
      .map(({ name: variable, standard }) => ({
        ...{ variable, standard },
        title: t(`ollamaServer.settings.${variable}.title`),
        text: t(`ollamaServer.settings.${variable}.text`),
      }))
      .filter(({ variable, title, text }) =>
        `${variable} ${title} ${text}`.toLowerCase().includes(wanted),
      )
    return rows.length > 0 ? [{ group, rows }] : []
  })
  return (
    <>
      <Notice
        title={t('ollamaServer.fixed')}
        text={t('ollamaServer.fixedText', { name })}
        actions={
          <a
            className={buttonClass({ size: 'small' })}
            href={guide}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('ollamaServer.guide')}
          </a>
        }
      />
      <SearchField label={t('ollamaServer.search')} value={search} onSearch={setSearch} />
      {found.length === 0 && <p className={styles.nothing}>{t('ui.noMatch')}</p>}
      {found.map(({ group, rows }) => (
        <Section key={group} title={t(`ollamaServer.groups.${group}`)}>
          <Card>
            {rows.map(({ variable, standard, title, text }) => (
              <Row
                key={variable}
                title={title}
                description={
                  <>
                    {text}
                    <code className={styles.variable}>{variable}</code>
                  </>
                }
                value={
                  typeof standard === 'object'
                    ? standard.is
                    : t(`ollamaServer.standards.${standard}`)
                }
              />
            ))}
          </Card>
        </Section>
      ))}
    </>
  )
}
