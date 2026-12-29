import { ContextMenu as BaseContext } from '@base-ui/react/context-menu'
import { Menu as Base } from '@base-ui/react/menu'
import { Fragment, type ReactElement } from 'react'
import { cx } from './cx'
import styles from './floating.module.css'
import { Icon } from './Icon'
import type { IconName } from './icons'
import { KeyHint } from './KeyHint'

export interface MenuEntry {
  label: string
  icon?: IconName
  keys?: readonly string[]
  /** Shown in red. Belongs last. */
  destructive?: boolean
  disabled?: boolean
  onSelect: () => void
}

/** Entries in groups. A line stands between two groups. */
export type MenuGroups = readonly { label?: string; entries: readonly MenuEntry[] }[]

function Entries({ groups }: { groups: MenuGroups }) {
  return groups.map((group, index) => (
    <Fragment key={group.label ?? group.entries[0]?.label ?? index}>
      {index > 0 && <Base.Separator className={styles.separator} />}
      <Base.Group>
        {group.label && <Base.GroupLabel className={styles.label}>{group.label}</Base.GroupLabel>}
        {group.entries.map((entry) => (
          <Base.Item
            key={entry.label}
            className={cx(styles.item, entry.destructive && styles.destructive)}
            disabled={entry.disabled ?? false}
            onClick={entry.onSelect}
          >
            {entry.icon && <Icon name={entry.icon} size={16} />}
            <span className={styles.text}>{entry.label}</span>
            {entry.keys && <KeyHint keys={entry.keys} />}
          </Base.Item>
        ))}
      </Base.Group>
    </Fragment>
  ))
}

type Trigger = ReactElement<Record<string, unknown>>

export interface MenuProps {
  trigger: Trigger
  groups: MenuGroups
  side?: 'bottom' | 'right' | 'top'
  align?: 'start' | 'end'
}

export function Menu({ trigger, groups, side = 'bottom', align = 'end' }: MenuProps) {
  return (
    <Base.Root>
      <Base.Trigger render={trigger} />
      <Base.Portal>
        <Base.Positioner className={styles.positioner} side={side} align={align} sideOffset={4}>
          <Base.Popup className={styles.popup}>
            <Entries groups={groups} />
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  )
}

/** The same entries on right-click and on the menu key. */
export function ContextMenu({ trigger, groups }: { trigger: Trigger; groups: MenuGroups }) {
  return (
    <BaseContext.Root>
      <BaseContext.Trigger render={trigger} />
      <BaseContext.Portal>
        <BaseContext.Positioner className={styles.positioner}>
          <BaseContext.Popup className={styles.popup}>
            <Entries groups={groups} />
          </BaseContext.Popup>
        </BaseContext.Positioner>
      </BaseContext.Portal>
    </BaseContext.Root>
  )
}
