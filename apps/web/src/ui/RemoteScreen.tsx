import RFB from '@novnc/novnc'
import { useEffect, useEffectEvent, useRef } from 'react'
import type { TerminalProps } from './Terminal'
import styles from './Console.module.css'
import { mayTakeFocus, soon } from './soon'
import type { KeyPress } from './typing'

/** What the page around it can do with the machine. */
export interface ScreenHands {
  ctrlAltDelete: () => void
  /** Presses one key after the other, as fast as a machine takes them. */
  type: (presses: readonly KeyPress[]) => Promise<void>
  focus: () => void
}

export interface RemoteScreenProps extends TerminalProps {
  password: string
  /** It is there, and whoever is here can type. */
  onOpen: (hands: ScreenHands) => void
}

/** Names of X11 for keys that carry no letter. */
const shiftKey = 0xffe1
const altGraphKey = 0xfe03
/** What X11 calls a letter. Only for screens that do not take places on a keyboard. */
function nameOf(letter: string): number {
  if (letter === '\n') return 0xff0d
  if (letter === '\t') return 0xff09
  const point = letter.codePointAt(0) ?? 0
  return point < 0x100 ? point : 0x1000000 + point
}
/** Faster than that, the login of a machine loses letters. */
const betweenKeysMs = 12

/** What a monitor at the machine would show. Loaded by `RemoteScreen` in onDemand.tsx. */
export function RemoteScreen({ label, connect, password, onOpen, onEnd }: RemoteScreenProps) {
  const place = useRef<HTMLDivElement>(null)
  const start = useEffectEvent((element: HTMLDivElement) => {
    const socket = connect()
    const screen = new RFB(element, socket, { credentials: { password } })
    screen.background = 'transparent'
    screen.scaleViewport = true
    let isOver = false
    const type = async (presses: readonly KeyPress[]) => {
      for (const { letter, code, shift, altGraph, dead } of presses) {
        if (isOver) return
        if (shift) screen.sendKey(shiftKey, 'ShiftLeft', true)
        if (altGraph) screen.sendKey(altGraphKey, 'AltRight', true)
        screen.sendKey(nameOf(letter), code)
        if (altGraph) screen.sendKey(altGraphKey, 'AltRight', false)
        if (shift) screen.sendKey(shiftKey, 'ShiftLeft', false)
        if (dead) screen.sendKey(nameOf(' '), 'Space')
        await new Promise((resolve) => setTimeout(resolve, betweenKeysMs))
      }
    }
    screen.addEventListener('connect', () => {
      const canvas = element.querySelector('canvas')
      canvas?.setAttribute('aria-label', label)
      canvas?.setAttribute('role', 'application')
      const hands = {
        ctrlAltDelete: () => {
          screen.sendCtrlAltDel()
        },
        type,
        focus: () => {
          screen.focus()
        },
      }
      if (mayTakeFocus()) hands.focus()
      onOpen(hands)
    })
    let code = 1000
    socket.addEventListener('close', (event) => {
      code = event.code
    })
    screen.addEventListener('disconnect', () => {
      if (!isOver) onEnd(code)
      isOver = true
    })
    return () => {
      isOver = true
      screen.disconnect()
    }
  })
  useEffect(() => soon(() => (place.current ? start(place.current) : () => undefined)), [])
  return <div ref={place} className={styles.screen} />
}
