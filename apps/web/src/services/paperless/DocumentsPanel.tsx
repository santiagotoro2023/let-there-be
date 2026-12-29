import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ListPanel } from '../../app/shell'
import { useDocuments, type SampleDocument } from '../../sample/documents'
import { Icon, PanelCard, PanelGroup } from '../../ui'
import { AppTools } from '../AppTools'

/** Which documents a view holds: "inbox", "all", or the name of a tag. */
export const viewHas = (view: string, { inbox, tags }: SampleDocument): boolean =>
  view === 'all' || (view === 'inbox' ? inbox : tags.includes(view))

export function DocumentsPanel({ view }: { view: string }) {
  const { t } = useTranslation()
  const documents = useDocuments()
  const tags = [...new Set(documents.flatMap((one) => one.tags))].sort()
  const link = (to: string) => (
    <Link
      to="/a/$app"
      params={{ app: 'paperless' }}
      search={{ view: to }}
      activeProps={{}}
      aria-current={view === to ? 'page' : undefined}
    />
  )
  const count = (of: string) => documents.filter((one) => viewHas(of, one)).length
  return (
    <ListPanel title={t('category.documents')} tools={<AppTools id="paperless" />}>
      <PanelCard
        title={t('documents.inbox')}
        lead={<Icon name="inbox" />}
        end={count('inbox')}
        link={link('inbox')}
      />
      <PanelCard
        title={t('documents.all')}
        lead={<Icon name="file-text" />}
        end={count('all')}
        link={link('all')}
      />
      <PanelGroup title={t('documents.tags')}>
        {tags.map((tag) => (
          <PanelCard key={tag} title={tag} end={count(tag)} link={link(tag)} />
        ))}
      </PanelGroup>
    </ListPanel>
  )
}
