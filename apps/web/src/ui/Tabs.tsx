import { Tabs as Base } from '@base-ui/react/tabs'
import type { ReactNode } from 'react'
import styles from './Tabs.module.css'

export interface TabEntry<Value extends string> {
  value: Value
  label: string
  count?: number
}

interface TabsProps<Value extends string> {
  label: string
  tabs: readonly TabEntry<Value>[]
  value: Value
  onChange: (value: Value) => void
  /** Search and buttons on the same line. */
  end?: ReactNode
  /** For a page whose content is the same for every tab, only filtered. */
  panel?: Value
  children?: ReactNode
}

/** The panels inside are `TabPanel`s. */
export function Tabs<Value extends string>(props: TabsProps<Value>) {
  const { label, tabs, value, onChange, end, panel, children } = props
  return (
    <Base.Root
      value={value}
      onValueChange={(next: Value) => {
        onChange(next)
      }}
    >
      <div className={styles.bar} data-tab-bar="">
        <Base.List className={styles.list} aria-label={label} activateOnFocus>
          {tabs.map((tab) => (
            <Base.Tab key={tab.value} value={tab.value} className={styles.tab}>
              <span className={styles.words}>
                {tab.label}
                {tab.count !== undefined && <span className={styles.count}>{tab.count}</span>}
              </span>
            </Base.Tab>
          ))}
          <Base.Indicator className={styles.indicator} />
        </Base.List>
        {end && <div className={styles.end}>{end}</div>}
      </div>
      {panel === undefined ? children : <TabPanel value={panel}>{children}</TabPanel>}
    </Base.Root>
  )
}

export function TabPanel({ value, children }: { value: string; children: ReactNode }) {
  return (
    <Base.Panel value={value} className={styles.panel}>
      {children}
    </Base.Panel>
  )
}
