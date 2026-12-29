import { lazy, Suspense } from 'react'
import type { ChartProps } from './Chart'
import type { CodeEditorProps } from './CodeEditor'

/* Large libraries, loaded only by the pages that show them (docs/ARCHITECTURE.md). The room they
   take is kept free meanwhile, so that nothing jumps. */

const LazyChart = lazy(() => import('./Chart').then(({ Chart }) => ({ default: Chart })))
const LazyEditor = lazy(() =>
  import('./CodeEditor').then(({ CodeEditor }) => ({ default: CodeEditor })),
)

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
