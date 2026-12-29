import { lazy, Suspense } from 'react'
import type { ChartProps } from './Chart'
import type { CodeEditorProps } from './CodeEditor'
import type { SortingProps } from './Sorting'

/* Large libraries, loaded only by the pages that show them (docs/ARCHITECTURE.md). The room they
   take is kept free meanwhile, so that nothing jumps. */

const LazyChart = lazy(() => import('./Chart').then(({ Chart }) => ({ default: Chart })))
const LazyEditor = lazy(() =>
  import('./CodeEditor').then(({ CodeEditor }) => ({ default: CodeEditor })),
)

const LazySorting = lazy(() => import('./Sorting').then(({ Sorting }) => ({ default: Sorting })))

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
    <Suspense fallback={<div style={{ height: (props.height ?? 160) + 28 }} />}>
      <LazyChart {...props} />
    </Suspense>
  )
}

export function CodeEditor(props: CodeEditorProps) {
  return (
    <Suspense fallback={<div style={{ height: props.height ?? 320 }} />}>
      <LazyEditor {...props} />
    </Suspense>
  )
}
