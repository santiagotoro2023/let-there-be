import { cloneElement, type ReactElement, type ReactNode } from 'react'
import styles from './PanelCard.module.css'

interface PanelCardProps {
  title: string
  /** The second line. Compact lists leave it out, so nothing important belongs only here. */
  second?: string
  lead?: ReactNode
  end?: ReactNode
  /** A router link without children. It sets `aria-current` on the open one. */
  link: ReactElement<{ className?: string; children?: ReactNode }>
}

/** One entry of the list panel. The open one is the only place with a gradient. */
export function PanelCard({ title, second, lead, end, link }: PanelCardProps) {
  return cloneElement(link, {
    className: styles.entry ?? '',
    children: (
      <>
        {lead}
        <span className={styles.words}>
          <span className={styles.title}>{title}</span>
          {second && <span className={styles.second}>{second}</span>}
        </span>
        {end && <span className={styles.end}>{end}</span>}
      </>
    ),
  })
}

/** A headline over some of the entries. */
export function PanelGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.group} role="group" aria-label={title}>
      <h3 className={styles.headline}>{title}</h3>
      {children}
    </div>
  )
}
