import { useMemo, useState } from 'react'
import { useLocale } from '../i18n/format'
import {
  Button,
  Card,
  Chart,
  CodeEditor,
  LogView,
  Section,
  Status,
  Table,
  WidgetGrid,
  type LogLine,
  type TableColumn,
  type Widget,
} from '../ui'

interface Thing {
  id: string
  name: string
  state: 'ok' | 'bad' | 'idle'
  memory: number
  address: string | undefined
}

const things: Thing[] = [
  { id: '1', name: 'thing-10', state: 'ok', memory: 4, address: '10.0.0.10' },
  { id: '2', name: 'thing-2', state: 'bad', memory: 16, address: '10.0.0.2' },
  { id: '3', name: 'Übung', state: 'idle', memory: 2, address: undefined },
  {
    id: '4',
    name: 'a-name-that-is-much-longer-than-the-others-01',
    state: 'ok',
    memory: 32,
    address: '10.0.0.4',
  },
]

const words = { ok: 'Running', bad: 'Failed', idle: 'Stopped' }

const columns: TableColumn<Thing>[] = [
  { id: 'name', header: 'Name', cell: ({ name }) => name, sortBy: ({ name }) => name },
  {
    id: 'state',
    header: 'State',
    cell: ({ state }) => <Status tone={state} word={words[state]} />,
    sortBy: ({ state }) => state,
  },
  {
    id: 'address',
    header: 'Address',
    cell: ({ address }) => address,
    sortBy: ({ address }) => address,
  },
  {
    id: 'memory',
    header: 'Memory',
    cell: ({ memory }) => `${String(memory)} GiB`,
    sortBy: ({ memory }) => memory,
    align: 'end',
  },
]

const start = Date.UTC(2026, 11, 29, 8) / 1000
const times = Array.from({ length: 120 }, (_, i) => start + i * 60)
const wave = (phase: number, size: number) =>
  times.map((_, i) => (i > 60 && i < 72 ? null : size * (1.4 + Math.sin(i / 9 + phase))))

const nothing = () => undefined

const code = `services:
  photos:
    image: example/photos:1.2.3 # a comment
    ports:
      - "2283:2283"
    restart: always
`

export function GalleryData() {
  const locale = useLocale()
  const percent = useMemo(() => {
    const number = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
    return (value: number) => number.format(value / 100)
  }, [locale])
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(['2']))
  const [text, setText] = useState(code)
  const [lines, setLines] = useState<LogLine[]>(() =>
    Array.from({ length: 400 }, (_, i) => ({
      id: i,
      time: `08:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`,
      text: i % 37 === 5 ? 'Could not open the file, trying again' : `Line number ${String(i)}`,
      ...(i % 37 === 5 && { tone: 'warn' as const }),
    })),
  )
  const [editing, setEditing] = useState(false)
  const [order, setOrder] = useState<Pick<Widget, 'id' | 'size'>[]>([
    { id: 'load', size: { w: 2, h: 2 } },
    { id: 'one', size: { w: 1, h: 1 } },
    { id: 'two', size: { w: 1, h: 1 } },
    { id: 'three', size: { w: 2, h: 1 } },
  ])

  return (
    <>
      <Section title="Table" count={things.length}>
        <Table
          label="Things"
          columns={columns}
          entries={things}
          idOf={({ id }) => id}
          nameOf={({ name }) => name}
          sortedBy={{ id: 'name', desc: false }}
          link={({ id }) => <a href={`#${id}`} />}
          menu={() => [
            { entries: [{ label: 'Rename', icon: 'pencil', onSelect: nothing }] },
            { entries: [{ label: 'Remove', icon: 'trash', destructive: true, onSelect: nothing }] },
          ]}
          selection={{ chosen, onChange: setChosen }}
        />
      </Section>
      <Section title="Chart">
        <Card>
          <Chart
            label="Load in the last two hours"
            times={times}
            series={[
              { label: 'Processor', values: wave(0, 28) },
              { label: 'Memory', values: wave(2, 20) },
            ]}
            format={percent}
            max={100}
          />
        </Card>
      </Section>
      <Section
        title="Widgets"
        action={
          <Button
            size="small"
            onClick={() => {
              setEditing(!editing)
            }}
          >
            {editing ? 'Done' : 'Edit'}
          </Button>
        }
      >
        <WidgetGrid
          label="Widgets"
          editing={editing}
          widgets={order.map(({ id, size }) => ({
            id,
            size,
            title: id,
            sizes: [
              { w: 1, h: 1 },
              { w: 2, h: 1 },
              { w: 2, h: 2 },
            ],
            ...(id === 'one' && { keep: 'Stays while there is a problem' }),
            content:
              id === 'load' ? (
                <Chart
                  label="Load"
                  times={times}
                  series={[{ label: 'Processor', values: wave(0, 28) }]}
                  format={percent}
                  max={100}
                  height={140}
                />
              ) : (
                'Content'
              ),
          }))}
          onMove={(from, to) => {
            setOrder((current) => {
              const next = [...current]
              next.splice(to, 0, ...next.splice(from, 1))
              return next
            })
          }}
          onResize={(id, size) => {
            setOrder((current) => current.map((one) => (one.id === id ? { id, size } : one)))
          }}
          onRemove={(id) => {
            setOrder((current) => current.filter((one) => one.id !== id))
          }}
        />
      </Section>
      <Section title="Code">
        <CodeEditor
          label="Compose file"
          language="yaml"
          value={text}
          onChange={setText}
          errors={[{ line: 3, message: 'This image does not exist.' }]}
          height={200}
        />
      </Section>
      <Section
        title="Log"
        action={
          <Button
            size="small"
            onClick={() => {
              setLines((current) => [
                ...current,
                { id: current.length, time: '09:00:00', text: 'A new line', tone: 'bad' },
              ])
            }}
          >
            Add a line
          </Button>
        }
      >
        <LogView label="Log of the thing" lines={lines} height={220} />
      </Section>
    </>
  )
}
