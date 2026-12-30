import type { App, HostsOverview } from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { useServer } from '../../server/queries'
import { useRead } from '../../services/service'
import { HostMeters } from '../hosts/HostMeters'
import { Choices } from './Choices'
import { SetupFrame } from './SetupFrame'
import { changeSetup } from './state'

/** Installed from a Proxmox host, which is connected already (deploy/install-on-proxmox.sh). */
function Connected({ app }: { app: App }) {
  const { t } = useTranslation()
  const hosts = useRead<HostsOverview>(app, 'hosts', {}, { every: 10 })
  return (
    <SetupFrame
      step="host"
      title={t('setup.host.found')}
      why={t('setup.host.foundText')}
      next={t('setup.host.good')}
    >
      <Loaded from={hosts}>{(found) => <HostMeters {...found} />}</Loaded>
    </SetupFrame>
  )
}

function Ask() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [way, setWay] = useState<'proxmox' | 'none'>('proxmox')
  return (
    <SetupFrame
      step="host"
      title={t('setup.host.title')}
      why={t('setup.host.why')}
      onNext={async () => {
        if (way === 'none') return true
        await navigate({ to: '/guide/proxmox/$step', params: { step: 'rights' } })
        // Only now: a wizard that is over sends whoever still stands in it to Home. The guide asks the
        // rest, and Add app offers it again to whoever leaves it.
        changeSetup({ mode: 'later' })
        return false
      }}
    >
      <Choices
        label={t('setup.host.title')}
        value={way}
        onChange={setWay}
        options={(['proxmox', 'none'] as const).map((value) => ({
          value,
          title: t(`setup.host.${value}`),
          text: t(`setup.host.${value}Text`),
        }))}
      />
    </SetupFrame>
  )
}

/** Where apps should run (docs/FIRST-RUN.md section 1, step 5). */
export function HostStep() {
  const apps = useServer<{ apps: App[] }>('/apps')
  return (
    <Loaded from={apps}>
      {({ apps: all }) => {
        const app = all.find(({ connector }) => connector === 'proxmox')
        return app ? <Connected app={app} /> : <Ask />
      }}
    </Loaded>
  )
}
