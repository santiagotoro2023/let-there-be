import { lazy, Suspense, useState, type ComponentType } from 'react'
import type { ChartProps } from './Chart'
import type { CodeEditorProps } from './CodeEditor'
import type { ConfirmProps } from './ConfirmDialog'
import type { ColumnsProps } from './ColumnsDialog'
import consoles from './Console.module.css'
import { patiently } from './patiently'
import type { RemoteScreenProps } from './RemoteScreen'
import type { SortingProps } from './Sorting'
import type { TerminalProps } from './Terminal'
import { rem } from './scale'

/* Loaded only by the pages that show them (docs/ARCHITECTURE.md). The room they
   take is kept free meanwhile, so that nothing jumps. */

const late = <Props,>(load: () => Promise<ComponentType<Props>>) =>
  lazy(async () => ({ default: await patiently(load) }))

const LazyChart = late(() => import('./Chart').then(({ Chart }) => Chart))
const LazyEditor = late(() => import('./CodeEditor').then(({ CodeEditor }) => CodeEditor))

const LazySorting = late(() => import('./Sorting').then(({ Sorting }) => Sorting))

const LazyConfirm = late(() => import('./ConfirmDialog').then(({ ConfirmDialog }) => ConfirmDialog))

const LazyColumns = late(() => import('./ColumnsDialog').then(({ ColumnsDialog }) => ColumnsDialog))

const LazyTerminal = late(() => import('./Terminal').then(({ Terminal }) => Terminal))

const LazyScreen = late(() => import('./RemoteScreen').then(({ RemoteScreen }) => RemoteScreen))

/** Loaded when somebody first arranges a table. */
export function ColumnsDialog(props: ColumnsProps) {
  const [used, setUsed] = useState(props.open)
  if (props.open && !used) setUsed(true)
  if (!used) return null
  return (
    <Suspense>
      <LazyColumns {...props} />
    </Suspense>
  )
}

/** Loaded when the first question is asked, then it stays, so that it can also close softly. */
export function ConfirmDialog(props: ConfirmProps) {
  const [used, setUsed] = useState(props.open)
  if (props.open && !used) setUsed(true)
  if (!used) return null
  return (
    <Suspense>
      <LazyConfirm {...props} />
    </Suspense>
  )
}

export function Sorting(props: SortingProps) {
  return (
    <Suspense>
      <LazySorting {...props} />
    </Suspense>
  )
}

export function Chart(props: ChartProps) {
  // The line of values above the plot is 28px high.
  return (
    <Suspense fallback={<div style={{ height: rem((props.height ?? 160) + 28) }} />}>
      <LazyChart {...props} />
    </Suspense>
  )
}

export function CodeEditor(props: CodeEditorProps) {
  const { height = 320 } = props
  return (
    <Suspense fallback={<div style={{ height: rem(height) }} />}>
      <LazyEditor {...props} />
    </Suspense>
  )
}

export function Terminal(props: TerminalProps) {
  return (
    <Suspense fallback={<div className={consoles.terminal} />}>
      <LazyTerminal {...props} />
    </Suspense>
  )
}

export function RemoteScreen(props: RemoteScreenProps) {
  return (
    <Suspense fallback={<div className={consoles.screen} />}>
      <LazyScreen {...props} />
    </Suspense>
  )
}
