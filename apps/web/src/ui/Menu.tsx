import { ContextMenu as BaseContext } from '@base-ui/react/context-menu'
import { Menu as Base } from '@base-ui/react/menu'
import { Fragment, useRef, type ReactElement } from 'react'
import { cx } from './cx'
import styles from './floating.module.css'
import { Icon } from './Icon'
import type { IconName } from './icons'
import { KeyHint } from './KeyHint'

export interface MenuEntry {
  label: string
  icon?: IconName
  keys?: readonly string[] | undefined
  /** Shown in red. Belongs last. */
  destructive?: boolean
  disabled?: boolean
  /** One of several, of which one counts. All entries of the group say it. */
  chosen?: boolean
  /** Opens something that takes the focus, so the menu does not give it back to its button. */
  leads?: boolean
  onSelect: () => void
}

/** Entries in groups. A line stands between two groups. */
export type MenuGroups = readonly { label?: string; entries: readonly MenuEntry[] }[]

/** Several to choose from. The one that counts has a sign. */
function Choices({ entries }: { entries: readonly MenuEntry[] }) {
  return (
    <Base.RadioGroup value={entries.find(({ chosen }) => chosen)?.label ?? ''}>
      {entries.map(({ label, disabled = false, onSelect }) => (
        <Base.RadioItem
          key={label}
          value={label}
          className={styles.item}
          disabled={disabled}
          closeOnClick
          onClick={onSelect}
        >
          <span className={styles.text}>{label}</span>
          <Base.RadioItemIndicator>
            <Icon name="check" size={16} />
          </Base.RadioItemIndicator>
        </Base.RadioItem>
      ))}
    </Base.RadioGroup>
  )
}

function Entries({ groups, onLead }: { groups: MenuGroups; onLead?: () => void }) {
  return groups.map((group, index) => (
    <Fragment key={group.label ?? group.entries[0]?.label ?? index}>
      {index > 0 && <Base.Separator className={styles.separator} />}
      <Base.Group>
        {group.label && <Base.GroupLabel className={styles.label}>{group.label}</Base.GroupLabel>}
        {group.entries[0]?.chosen !== undefined && <Choices entries={group.entries} />}
        {(group.entries[0]?.chosen === undefined ? group.entries : []).map((entry) => (
          <Base.Item
            key={entry.label}
            className={cx(styles.item, entry.destructive && styles.destructive)}
            disabled={entry.disabled ?? false}
            onClick={() => {
              if (entry.leads) onLead?.()
              entry.onSelect()
            }}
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

/**
 * Whether a menu that closes gives the focus back to its button. A dialog that one of its entries
 * has opened may have it already, and somebody types there.
 */
function useReturn() {
  const popup = useRef<HTMLDivElement>(null)
  const mayReturn = () => {
    const now = document.activeElement
    return !now || now === document.body || Boolean(popup.current?.contains(now))
  }
  return { popup, mayReturn }
}

export function Menu({ trigger, groups, side = 'bottom', align = 'end' }: MenuProps) {
  const leads = useRef(false)
  const { popup, mayReturn } = useReturn()
  return (
    <Base.Root
      onOpenChange={(open) => {
        if (open) leads.current = false
      }}
    >
      <Base.Trigger render={trigger} />
      <Base.Portal>
        <Base.Positioner className={styles.positioner} side={side} align={align} sideOffset={4}>
          <Base.Popup
            ref={popup}
            className={styles.popup}
            finalFocus={() => !leads.current && mayReturn()}
          >
            <Entries
              groups={groups}
              onLead={() => {
                leads.current = true
              }}
            />
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  )
}

/** The same entries on right-click and on the menu key. */
export function ContextMenu({ trigger, groups }: { trigger: Trigger; groups: MenuGroups }) {
  const { popup, mayReturn } = useReturn()
  return (
    <BaseContext.Root>
      <BaseContext.Trigger render={trigger} />
      <BaseContext.Portal>
        <BaseContext.Positioner className={styles.positioner}>
          <BaseContext.Popup ref={popup} className={styles.popup} finalFocus={mayReturn}>
            <Entries groups={groups} />
          </BaseContext.Popup>
        </BaseContext.Positioner>
      </BaseContext.Portal>
    </BaseContext.Root>
  )
}
