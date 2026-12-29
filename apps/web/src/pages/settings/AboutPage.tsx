import { brand } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { Card, Row } from '../../ui'

const source = 'https://github.com/santiagotoro2023/let-there-be'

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
        <Row title={t('apps.version')} value="0.1.0" />
        <Row title={t('about.licence')} value="MIT" />
        {links.map(([id, address]) => (
          <Row
            key={id}
            title={t(`about.${id}`)}
            link={<a href={address} target="_blank" rel="noreferrer" />}
          />
        ))}
      </Card>
    </Stage>
  )
}
