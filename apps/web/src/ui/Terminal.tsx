import { Terminal as Xterm, type ITheme } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useEffect, useEffectEvent, useRef } from 'react'
import styles from './Console.module.css'
import { nonce } from './nonce'
import { mayTakeFocus, soon } from './soon'

export interface TerminalProps {
  label: string
  /** Opens the connection. Called once. */
  connect: () => WebSocket
  onEnd: (code: number) => void
}

/**
 * xterm writes style elements, which the page refuses without the nonce. It creates all of them while
 * it opens, and has no option for this. Nothing else can come in between.
 */
function openWithNonce(terminal: Xterm, element: HTMLElement): void {
  const create: (tag: string) => HTMLElement = document.createElement.bind(document)
  document.createElement = (tag: string) => {
    const made = create(tag)
    if (tag === 'style') made.nonce = nonce
    return made
  }
  try {
    terminal.open(element)
  } finally {
    // Below it, the one of the browser is still there.
    Reflect.deleteProperty(document, 'createElement')
  }
}

const colours = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'] as const

function themeOf(look: CSSStyleDeclaration): ITheme {
  const colour = (name: string) => look.getPropertyValue(name).trim()
  const theme: ITheme = {
    ...{ background: colour('--ground'), foreground: colour('--ink'), cursor: colour('--ink') },
    ...{ cursorAccent: colour('--ground'), selectionBackground: colour('--line-field') },
  }
  for (const name of colours) {
    theme[name] = colour(`--terminal-${name}`)
    theme[`bright${name[0]?.toUpperCase() ?? ''}${name.slice(1)}` as 'brightRed'] = colour(
      `--terminal-${name}-bright`,
    )
  }
  return theme
}

/** A text console. Loaded by `Terminal` in onDemand.tsx. */
export function Terminal({ label, connect, onEnd }: TerminalProps) {
  const place = useRef<HTMLDivElement>(null)
  const start = useEffectEvent((element: HTMLDivElement) => {
    const look = getComputedStyle(element)
    const terminal = new Xterm({
      ...{ fontFamily: look.fontFamily, fontSize: Number.parseFloat(look.fontSize) },
      ...{ lineHeight: 1.2, theme: themeOf(look) },
      // Programs choose colours for a background that they do not know.
      ...{ minimumContrastRatio: 4.5, cursorBlink: false, scrollback: 5000 },
    })
    openWithNonce(terminal, element)
    terminal.textarea?.setAttribute('aria-label', label)
    terminal.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown' || !event.ctrlKey || event.altKey || event.shiftKey) return true
      const key = event.key.toLowerCase()
      // As everywhere else. Without something marked, Ctrl C ends a program.
      return !(key === 'v' || (key === 'c' && terminal.hasSelection()))
    })
    const fit = () => {
      const screen = element.querySelector('.xterm-screen')?.getBoundingClientRect()
      if (!screen?.width || element.clientWidth === 0) return
      const { paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(element)
      const inside = {
        width:
          element.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight),
        height:
          element.clientHeight - Number.parseFloat(paddingTop) - Number.parseFloat(paddingBottom),
      }
      const columns = Math.floor(inside.width / (screen.width / terminal.cols))
      const rows = Math.floor(inside.height / (screen.height / terminal.rows))
      terminal.resize(Math.max(20, columns), Math.max(4, rows))
    }
    const socket = connect()
    const send = (data: string | Uint8Array<ArrayBuffer>) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(data)
    }
    const saySize = () => {
      send(JSON.stringify({ columns: terminal.cols, rows: terminal.rows }))
    }
    const encoder = new TextEncoder()
    terminal.onData((text) => {
      send(encoder.encode(text))
    })
    terminal.onBinary((text) => {
      send(Uint8Array.from(text, (one) => one.charCodeAt(0)))
    })
    terminal.onResize(saySize)
    const watch = new ResizeObserver(fit)
    watch.observe(element)
    // The letters are measured, so they have to be there.
    void document.fonts.load(`${look.fontSize} ${look.fontFamily}`).then(fit)
    socket.addEventListener('open', () => {
      saySize()
      if (mayTakeFocus()) terminal.focus()
    })
    socket.addEventListener('message', ({ data }) => {
      terminal.write(new Uint8Array(data as ArrayBuffer))
    })
    let isLeaving = false
    socket.addEventListener('close', ({ code }) => {
      if (!isLeaving) onEnd(code)
    })
    return () => {
      isLeaving = true
      watch.disconnect()
      socket.close()
      terminal.dispose()
    }
  })
  useEffect(() => soon(() => (place.current ? start(place.current) : () => undefined)), [])
  return <div ref={place} className={styles.terminal} />
}
