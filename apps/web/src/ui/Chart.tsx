import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import UPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import { useLocale } from '../i18n/format'
import styles from './Chart.module.css'
import { cx } from './cx'
import { rem, scaleNow } from './scale'

export interface ChartSeries {
  label: string
  /** One value per time. `null` where nothing was measured: the line then has a gap. */
  values: readonly (number | null)[]
}

export interface ChartProps {
  /** What is shown. Read out. */
  label: string
  /** Seconds since 1970, ascending. */
  times: readonly number[]
  /** One or two of the same unit. Two units are two charts. */
  series: readonly [ChartSeries] | readonly [ChartSeries, ChartSeries]
  /** Writes a value with its unit, on the axis and in the readout. */
  format: (value: number) => string
  /** The top of the axis, for example 100 for percent. Otherwise it follows the values. */
  max?: number
  height?: number
}

const day = 24 * 60 * 60

/** Lines over time. The values above it are those under the pointer, otherwise the latest. */
export function Chart({ label, times, series, format, max, height = 160 }: ChartProps) {
  const { t } = useTranslation()
  const locale = useLocale()
  const holder = useRef<HTMLDivElement>(null)
  const plot = useRef<UPlot>(null)
  const [at, setAt] = useState<number | null>(null)
  const second = series[1]

  const data = useMemo(
    (): UPlot.AlignedData => [[...times], ...series.map(({ values }) => [...values])],
    [times, series],
  )
  // Read when the chart is drawn, so that new values do not rebuild it.
  const newest = useRef({ data, format })
  useEffect(() => {
    newest.current = { data, format }
    plot.current?.setData(data)
  }, [data, format])

  useEffect(() => {
    const element = holder.current
    if (!element) return
    const look = getComputedStyle(element)
    const scale = scaleNow()
    const color = (name: string) => look.getPropertyValue(name).trim()
    const font = `${String(12 * scale)}px ${look.fontFamily}`
    const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })
    const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric' })
    const axis: UPlot.Axis = { font, stroke: color('--ink-3'), ticks: { show: false } }

    const chart = new UPlot(
      {
        width: element.clientWidth,
        height: height * scale,
        padding: [8, 8, 0, 0],
        legend: { show: false },
        cursor: { y: false, drag: { x: false, y: false }, points: { size: 8 } },
        scales: {
          y: {
            range: (_, __, highest) => [0, max ?? (highest > 0 ? highest * 1.15 : 1)],
          },
        },
        axes: [
          {
            ...axis,
            grid: { show: false },
            space: 70 * scale,
            size: 24 * scale,
            values: ({ width, scales: { x } }, splits) => {
              const long = (splits.at(-1) ?? 0) - (splits[0] ?? 0) > 2 * day
              const from = x?.min ?? 0
              const span = (x?.max ?? 0) - from
              return splits.map((time) => {
                // A label at the edge would be cut off in the middle.
                const place = span > 0 ? ((time - from) / span) * (width - 50 * scale) : 0
                if (place < 20 * scale || place > width - 70 * scale) return ''
                return (long ? date : clock).format(time * 1000)
              })
            },
          },
          {
            ...axis,
            grid: { stroke: color('--line'), width: 1 },
            space: 40 * scale,
            // On its first pass uPlot has no values yet, although its types promise some.
            size: (_, values: string[] | null) =>
              scale * Math.max(32, ...(values ?? []).map((value) => value.length * 7 + 14)),
            values: (_, splits) => splits.map((value) => newest.current.format(value)),
          },
        ],
        series: [
          {},
          { stroke: color('--ink'), width: 1.5, points: { show: false } },
          ...(second
            ? [{ stroke: color('--ink-3'), width: 1.5, dash: [5, 4], points: { show: false } }]
            : []),
        ],
        hooks: {
          setCursor: [
            ({ cursor }) => {
              setAt(cursor.idx ?? null)
            },
          ],
        },
      },
      newest.current.data,
      element,
    )
    plot.current = chart
    const observer = new ResizeObserver(() => {
      chart.setSize({ width: element.clientWidth, height: height * scale })
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      chart.destroy()
      plot.current = null
    }
  }, [locale, height, max, second])

  const last = times.length - 1
  const shown = at ?? last
  const time = times[shown]

  const move = (index: number) => {
    const chart = plot.current
    const next = times[Math.max(0, Math.min(last, index))]
    if (chart && next !== undefined) chart.setCursor({ left: chart.valToPos(next, 'x'), top: 0 })
  }

  return (
    <figure className={styles.chart}>
      <figcaption className="visuallyHidden">{label}</figcaption>
      <div className={styles.readout} aria-live="polite">
        {series.map(({ label: name, values }, index) => {
          const value = values[shown]
          return (
            <span key={name} className={styles.series}>
              {second && <span className={cx(styles.key, index === 1 && styles.second)} />}
              {name} <b>{typeof value === 'number' ? format(value) : t('ui.notMeasured')}</b>
            </span>
          )
        })}
        {time !== undefined && (
          <time className={styles.when} dateTime={new Date(time * 1000).toISOString()}>
            {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
              time * 1000,
            )}
          </time>
        )}
      </div>
      <div
        ref={holder}
        className={styles.plot}
        style={{ height: rem(height) }}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.max(last, 0)}
        aria-valuenow={Math.max(shown, 0)}
        aria-valuetext={series
          .map(({ label: name, values }) => {
            const value = values[shown]
            return `${name} ${typeof value === 'number' ? format(value) : t('ui.notMeasured')}`
          })
          .join(', ')}
        onKeyDown={(event) => {
          const target = {
            ArrowLeft: shown - 1,
            ArrowRight: shown + 1,
            Home: 0,
            End: last,
          }[event.key]
          if (target === undefined) return
          event.preventDefault()
          move(target)
        }}
      />
    </figure>
  )
}
