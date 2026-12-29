import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Stage } from '../../app/shell'
import { useLocale } from '../../i18n/format'
import { useGuests } from '../../sample/lab'
import { Table } from '../../ui'
import { GuestState, MachinesPanel } from './MachinesPanel'
import { useGuestMenu } from './useGuestActions'

/** All machines in one table. */
export function MachinesPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const guests = useGuests()
  const { menuOf, dialog } = useGuestMenu()
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const percent = new Intl.NumberFormat(locale, { style: 'percent' })
  const running = guests.filter(({ state }) => state === 'running').length
  return (
    <>
      <MachinesPanel />
      <Stage
        title={t('category.machines')}
        description={t('machines.count', { running, total: guests.length })}
      >
        <Table
          label={t('category.machines')}
          entries={guests}
          idOf={({ id }) => id}
          nameOf={({ name }) => name}
          sortedBy={{ id: 'name', desc: false }}
          link={({ id }) => <Link to="/a/$app/vm/$vm" params={{ app: 'proxmox', vm: id }} />}
          menu={menuOf}
          columns={[
            {
              id: 'name',
              header: t('apps.name'),
              cell: ({ name }) => name,
              sortBy: ({ name }) => name,
            },
            {
              id: 'state',
              header: t('apps.state'),
              cell: (guest) => <GuestState guest={guest} />,
              sortBy: ({ state }) => state,
            },
            {
              id: 'host',
              header: t('hosts.host'),
              cell: ({ host }) => host,
              sortBy: ({ host }) => host,
            },
            {
              id: 'processor',
              header: t('home.processor'),
              align: 'end',
              cell: ({ processor }) => percent.format(processor / 100),
              sortBy: ({ processor }) => processor,
            },
            {
              id: 'memory',
              header: t('home.memory'),
              align: 'end',
              cell: ({ memory }) =>
                t('machines.of', {
                  used: number.format(memory.used),
                  total: number.format(memory.total),
                  unit: 'GiB',
                }),
              sortBy: ({ memory }) => memory.used,
            },
          ]}
        />
        {dialog}
      </Stage>
    </>
  )
}
