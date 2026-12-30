import type { App, HistoryRange, MachineHistory } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Card, Chart, Section, Segmented } from '../../ui'
import { useRead } from '../service'
import { useMachineWords } from './machines'
import styles from './proxmox.module.css'

/** What a machine or a host had to do lately. */
export function LoadHistory({
  app,
  read,
  of,
}: {
  app: App
  read: 'history' | 'host.history'
  of: Record<string, string>
}) {
  const { t } = useTranslation()
  const { percent, size } = useMachineWords()
  const [range, setRange] = useState<HistoryRange>('hour')
  const history = useRead<MachineHistory>(app, read, { ...of, range }, { every: 60 })
  const ranges = ['hour', 'day', 'week', 'month', 'year'] as const
  const perSecond = (value: number) => t('machines.perSecond', { size: size(value) })
  return (
    <Section
      title={t('machines.history')}
      action={
        <Segmented
          label={t('machines.range')}
          value={range}
          onChange={setRange}
          options={ranges.map((value) => ({ value, label: t(`machines.ranges.${value}`) }))}
        />
      }
    >
      <Loaded from={history}>
        {({ times, processor, memory, received, sent, read: from, written }) => (
          <>
            <Card>
              <div className={styles.chart}>
                <Chart
                  label={t('machines.load')}
                  times={times}
                  series={[
                    { label: t('machines.processor'), values: processor },
                    { label: t('machines.memory'), values: memory },
                  ]}
                  format={percent}
                  max={1}
                  height={220}
                />
              </div>
            </Card>
            <div className={styles.pair}>
              <Card>
                <div className={styles.chart}>
                  <Chart
                    label={t('machines.network')}
                    times={times}
                    series={[
                      { label: t('machines.received'), values: received },
                      { label: t('machines.sent'), values: sent },
                    ]}
                    format={perSecond}
                  />
                </div>
              </Card>
              {/* Proxmox measures this for machines only. */}
              {read === 'history' && (
                <Card>
                  <div className={styles.chart}>
                    <Chart
                      label={t('machines.disk')}
                      times={times}
                      series={[
                        { label: t('machines.read'), values: from },
                        { label: t('machines.written'), values: written },
                      ]}
                      format={perSecond}
                    />
                  </div>
                </Card>
              )}
            </div>
          </>
        )}
      </Loaded>
    </Section>
  )
}
