import { Collapsible } from '@base-ui/react/collapsible'
import type { ReactNode } from 'react'
import styles from './Disclosure.module.css'
import { Icon } from './Icon'

interface DisclosureProps {
  /** "Advanced", or what is inside. */
  label: string
  /** Open from the start, for example the log of something that failed. */
  open?: boolean
  children: ReactNode
}

/** What most people never need, one click deeper (docs/UX.md section 2). */
export function Disclosure({ label, open = false, children }: DisclosureProps) {
  return (
    <Collapsible.Root defaultOpen={open} className={styles.disclosure}>
      <Collapsible.Trigger className={styles.trigger}>
        <span className={styles.sign}>
          <Icon name="chevron-right" size={16} />
        </span>
        {label}
      </Collapsible.Trigger>
      <Collapsible.Panel className={styles.content}>{children}</Collapsible.Panel>
    </Collapsible.Root>
  )
}
