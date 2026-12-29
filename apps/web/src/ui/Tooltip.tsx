import { Tooltip as Base } from '@base-ui/react/tooltip'
import type { ReactElement } from 'react'
import floating from './floating.module.css'
import { KeyHint } from './KeyHint'
import styles from './Tooltip.module.css'

/** Goes once around the app, so that a second tooltip follows the first without waiting. */
export function Tooltips({ children }: { children: React.ReactNode }) {
  return <Base.Provider delay={400}>{children}</Base.Provider>
}

export interface TooltipProps {
  text: string
  keys?: readonly string[] | undefined
  side?: 'top' | 'right' | 'bottom' | 'left'
  children: ReactElement<Record<string, unknown>>
}

export function Tooltip({ text, keys, side = 'bottom', children }: TooltipProps) {
  return (
    <Base.Root>
      <Base.Trigger render={children} />
      <Base.Portal>
        <Base.Positioner className={floating.positioner} side={side} sideOffset={8}>
          <Base.Popup className={styles.popup}>
            {text}
            {keys && <KeyHint keys={keys} />}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  )
}
