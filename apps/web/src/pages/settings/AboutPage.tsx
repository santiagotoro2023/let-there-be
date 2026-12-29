import { brand } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { source } from '../../app/source'
import { version } from '../../app/version'
import { Card, Row } from '../../ui'

export function AboutPage() {
  const { t } = useTranslation()
  const links = [
    ['source', source],
    ['licences', `${source}/blob/main/THIRD-PARTY-LICENSES`],
    ['report', `${source}/issues`],
  ] as const
  return (
    <Stage width="settings" title={brand.name} description={t('about.text')}>
      <Card>
        <Row title={t('apps.version')} value={version} />
        <Row title={t('about.licence')} value="MIT" />
        {links.map(([id, address]) => (
          <Row
            key={id}
            title={t(`about.${id}`)}
            link={<a href={address} target="_blank" rel="noopener noreferrer" />}
          />
        ))}
      </Card>
    </Stage>
  )
}
