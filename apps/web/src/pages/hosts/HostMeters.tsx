import type { HostsOverview } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useMachineWords } from '../../services/proxmox/machines'
import { Meter } from '../../ui'
import frame from '../setup/setup.module.css'

/** What a host has, for the question whether it is the right one. */
export function HostMeters({ nodes, storages }: Pick<HostsOverview, 'nodes' | 'storages'>) {
  const { t } = useTranslation()
  const { amount, percent } = useMachineWords()
  return (
    <>
      {nodes.map((node) => {
        const mine = storages.filter(
          (one) => one.node === node.name && one.content.includes('images') && one.available,
        )
        const total = mine.reduce((sum, { disk }) => sum + disk.total, 0)
        const used = mine.reduce((sum, { disk }) => sum + (disk.used ?? 0), 0)
        return (
          <section key={node.name} className={frame.meters} aria-label={node.name}>
            <h2 className={frame.name}>{node.name}</h2>
            <Meter
              label={t('machines.processor')}
              value={node.processor}
              max={1}
              amount={t('machines.ofCores', {
                used: percent(node.processor),
                count: node.cores,
              })}
            />
            <Meter
              label={t('machines.memory')}
              value={node.memory.used ?? 0}
              max={node.memory.total}
              amount={amount(node.memory)}
            />
            {total > 0 && (
              <Meter
                label={t('hostGuide.host.disks')}
                value={used}
                max={total}
                amount={amount({ used, total })}
              />
            )}
          </section>
        )
      })}
    </>
  )
}
