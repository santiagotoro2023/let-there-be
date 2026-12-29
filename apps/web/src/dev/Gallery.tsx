import { useState, type ReactNode } from 'react'
import { ListPanel, Rail, Shell, Stage, StatusChip, type RailEntry } from '../app/shell'
import { accentOf, setPreferences, usePreferences, type Preferences } from '../app/preferences'
import { accents } from '../art/accent'
import { pictureIds } from '../art/pictures'
import { Thumbnail } from '../art/Thumbnail'
import {
  Button,
  Card,
  Checkbox,
  ChoiceTiles,
  Combobox,
  Composer,
  ConfirmDialog,
  ContextMenu,
  DirectoryCard,
  EmptyState,
  IconButton,
  KeyHint,
  LinkButton,
  LogoTile,
  Menu,
  Meter,
  Notice,
  NumberField,
  PanelCard,
  PictureStrip,
  RadioGroup,
  Row,
  SearchField,
  Section,
  Segmented,
  Select,
  Sheet,
  SkeletonRows,
  Status,
  Swatches,
  Switch,
  TabPanel,
  Tabs,
  TextArea,
  TextField,
  toast,
  type IconName,
  type MenuGroups,
} from '../ui'
import styles from './Gallery.module.css'
import { GalleryData } from './GalleryData'

const nothing = () => undefined

const entries: [string, IconName][] = [
  ['Machines', 'server'],
  ['Sites', 'globe'],
  ['Documents', 'file-text'],
  ['Chat and AI', 'message-text'],
  ['Media', 'video'],
  ['Files and photos', 'folder'],
  ['Network', 'shield'],
  ['Monitoring', 'chart'],
  ['Backup', 'save'],
  ['Add app', 'plus'],
]

const railEntry = ([label, icon]: [string, IconName], index: number): RailEntry => ({
  id: label,
  label,
  icon,
  render: <button type="button" aria-current={index === 0 ? 'page' : undefined} />,
  open: nothing,
  ...(label === 'Alerts' && { count: 2 }),
})

const menu: MenuGroups = [
  {
    entries: [
      { label: 'Open in new tab', icon: 'external-link', onSelect: nothing },
      { label: 'Rename', icon: 'pencil', keys: ['F2'], onSelect: nothing },
      { label: 'Not possible now', disabled: true, onSelect: nothing },
    ],
  },
  { entries: [{ label: 'Remove', icon: 'trash', destructive: true, onSelect: nothing }] },
]

const sizes = [
  { value: 'small', label: 'Small' },
  { value: 'middle', label: 'Middle' },
  { value: 'large', label: 'Large, with a name that is far too long for the field it stands in' },
] as const
type Size = (typeof sizes)[number]['value']

function Line({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className={styles.line}>
      <span className={styles.name}>{name}</span>
      {children}
    </div>
  )
}

/** Every component in every state. Development builds only. */
export function Gallery() {
  const { background, accent, railNames } = usePreferences()
  const [tab, setTab] = useState<'controls' | 'content' | 'data'>('controls')
  const [text, setText] = useState('')
  const [size, setSize] = useState<Size>('small')
  const [on, setOn] = useState(true)
  const [amount, setAmount] = useState<number | null>(2048)
  const [fruit, setFruit] = useState<Size | null>(null)
  const [opened, setOpened] = useState<'dialog' | 'danger' | 'sheet'>()
  const close = () => {
    setOpened(undefined)
  }

  return (
    <Shell
      background={background}
      accent={accentOf(accent).fill}
      names={railNames}
      rail={
        <Rail
          names={railNames}
          home={<a href="/dev/gallery" />}
          main={entries.map(railEntry)}
          foot={(
            [
              ['Alerts', 'bell'],
              ['Help', 'info-box'],
              ['Settings', 'gear'],
            ] as [string, IconName][]
          ).map((entry) => railEntry(entry, 1))}
        />
      }
      status={
        <>
          <StatusChip icon="clock">2 tasks</StatusChip>
          <StatusChip icon="home">Home network</StatusChip>
          <StatusChip>0.1.0</StatusChip>
        </>
      }
    >
      <ListPanel
        title="Gallery"
        tools={
          <>
            <IconButton icon="filter" label="Filter" look="panel" />
            <IconButton icon="search" label="Search" look="panel" />
          </>
        }
        action={{ label: 'New thing', icon: 'plus', keys: ['Alt', 'N'], onSelect: nothing }}
      >
        <PanelCard
          title="Selected entry"
          second="Second line"
          link={<a href="#one" aria-current="page" />}
        />
        <PanelCard title="Another" second="Second line" link={<a href="#two" />} end="4 min" />
        <PanelCard
          title="A name that goes on for much longer than the panel is wide"
          second="And a second line that does not end either, for good measure"
          link={<a href="#three" />}
        />
      </ListPanel>
      <Stage
        title="Gallery"
        description="Every component in every state."
        actions={
          <>
            <Button icon="download">Export</Button>
            <Button look="primary" icon="plus">
              Create
            </Button>
          </>
        }
      >
        <Tabs
          label="Gallery"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'controls', label: 'Controls', count: 9 },
            { value: 'content', label: 'Content', count: 8 },
            { value: 'data', label: 'Data', count: 5 },
          ]}
          end={
            <div style={{ width: 280 }}>
              <SearchField label="Search the gallery" value={text} onSearch={setText} />
            </div>
          }
        >
          <TabPanel value="controls">
            <Section title="Buttons" action={<LinkButton>See all</LinkButton>}>
              <Card>
                {(['primary', 'secondary', 'quiet', 'danger'] as const).map((look) => (
                  <Line key={look} name={look}>
                    <Button look={look}>Save</Button>
                    <Button look={look} icon="plus">
                      Add app
                    </Button>
                    <Button look={look} busy>
                      Save
                    </Button>
                    <Button look={look} disabled>
                      Save
                    </Button>
                    <Button look={look} size="small">
                      Connect
                    </Button>
                    <Button look={look} size="footer">
                      Stop VM
                    </Button>
                  </Line>
                ))}
                <Line name="icon">
                  <IconButton icon="reload" label="Refresh" />
                  <IconButton icon="reload" label="Refresh" look="secondary" />
                  <IconButton icon="more-horizontal" label="More" size="small" />
                  <IconButton icon="reload" label="Refresh" disabled />
                  <Menu
                    groups={menu}
                    trigger={<IconButton icon="more-vertical" label="Actions" look="secondary" />}
                  />
                  <ContextMenu groups={menu} trigger={<Button>Right-click here</Button>} />
                  <KeyHint keys={['Ctrl', 'K']} />
                </Line>
              </Card>
            </Section>
            <Section title="Fields">
              <Card>
                <div className={styles.columns}>
                  <TextField label="Name" placeholder="web-01" help="Shown in the sidebar." />
                  <TextField label="Address" code defaultValue="https://10.0.0.12:8006" />
                  <TextField
                    label="Port"
                    defaultValue="99999"
                    error="A port is a number from 1 to 65535."
                  />
                  <NumberField
                    label="Memory"
                    unit="MiB"
                    value={amount}
                    onChange={setAmount}
                    min={256}
                    step={256}
                  />
                  <Select label="Size" options={sizes} value={size} onChange={setSize} />
                  <Combobox
                    label="Storage"
                    options={sizes}
                    value={fruit}
                    onChange={setFruit}
                    placeholder="Type to search"
                  />
                  <TextField label="Not now" disabled defaultValue="Cannot be changed" />
                  <TextArea label="Note" help="Only you see this." />
                  <Select
                    label="Not now"
                    options={sizes}
                    value={size}
                    onChange={setSize}
                    disabled
                  />
                </div>
              </Card>
            </Section>
            <Section title="Choices">
              <Card>
                <Line name="Switch">
                  <Switch label="On" checked={on} onChange={setOn} />
                  <Switch label="Off" checked={!on} onChange={nothing} />
                  <Switch label="Off, disabled" checked={false} onChange={nothing} disabled />
                  <Switch label="On, disabled" checked onChange={nothing} disabled />
                </Line>
                <Line name="Checkbox">
                  <Checkbox label="Include disks" checked={on} onChange={setOn} />
                  <Checkbox label="Some of them" partly checked={false} onChange={nothing} />
                  <Checkbox label="Empty" checked={false} onChange={nothing} />
                  <Checkbox label="Not now" checked onChange={nothing} disabled />
                </Line>
                <Line name="Segmented">
                  <Segmented
                    label="Clock"
                    value={size === 'large' ? 'small' : size}
                    onChange={setSize}
                    options={sizes.slice(0, 2)}
                  />
                </Line>
                <Line name="Tiles">
                  <ChoiceTiles
                    label="Density"
                    value={size}
                    onChange={setSize}
                    options={sizes.map(({ value }) => ({
                      value,
                      label: value,
                      preview: <span className={styles.sample} style={{ display: 'block' }} />,
                    }))}
                  />
                </Line>
                <Line name="Swatches">
                  <Swatches
                    label="Accent"
                    value={accent}
                    onChange={(value) => {
                      setPreferences({ accent: value as Preferences['accent'] })
                    }}
                    options={Object.entries(accents).map(([value, { fill }]) => ({
                      value,
                      label: value,
                      color: fill,
                    }))}
                    own={{ label: 'Own colour' }}
                  />
                </Line>
                <Line name="Pictures">
                  <div className={styles.strip}>
                    <PictureStrip
                      label="Background"
                      value={background}
                      onChange={(value) => {
                        setPreferences({ background: value })
                      }}
                      options={[
                        { value: 'none', label: 'No picture' },
                        ...pictureIds.map((id) => ({
                          value: id,
                          label: id,
                          picture: <Thumbnail id={id} accent={accentOf(accent).fill} />,
                        })),
                      ]}
                      backLabel="Back"
                      onwardLabel="Onward"
                    />
                  </div>
                </Line>
                <Line name="Composer">
                  <div className={styles.strip}>
                    <Composer
                      label="Message"
                      placeholder="Ask something"
                      sendLabel="Send"
                      draft="gallery"
                      onSend={(text) => {
                        toast.done(text)
                        return Promise.resolve(true)
                      }}
                      start={<IconButton icon="plus" label="Attach" />}
                    />
                  </div>
                </Line>
                <Line name="Radio">
                  <RadioGroup
                    label="Where should it run?"
                    value={size}
                    onChange={setSize}
                    options={sizes.map((option) => ({ ...option, hint: 'What this means' }))}
                  />
                </Line>
              </Card>
            </Section>
          </TabPanel>
          <TabPanel value="content">
            <Notice
              title="These settings apply to everyone"
              text="Each person can change them for themselves, except for the ones you lock."
              actions={
                <>
                  <Button look="quiet">Got it</Button>
                  <Button>Open defaults</Button>
                </>
              }
            />
            <Section title="Rows" description="What a card usually holds." count={4}>
              <Card>
                <Row
                  icon="users"
                  title="Users"
                  description="Who can sign in, and what they may do"
                  link={<a href="#users" />}
                />
                <Row
                  icon="save"
                  title="Backup"
                  description="Every night at 03:00"
                  value="12.4 GB"
                  onClick={nothing}
                />
                <Row
                  title="Grain"
                  description="Fine texture on sidebar and list"
                  end={<Switch label="Grain" checked={on} onChange={setOn} />}
                />
                <Row
                  tile={<LogoTile name="Paperless" />}
                  title="A service with a name that is considerably longer than anybody expected it to be when this row was drawn"
                  description="A description that also goes on and on, because somebody pasted a whole paragraph into the field, and nobody stopped them from doing so."
                  end={<Status tone="bad" word="Not reachable" />}
                />
              </Card>
            </Section>
            <Section title="Directory">
              <DirectoryCard>
                {['Jellyfin', 'Immich', 'Vaultwarden', 'Nextcloud', 'Ollama'].map((name) => (
                  <Row
                    key={name}
                    tile={<LogoTile name={name} />}
                    title={name}
                    description="One sentence that says what it does"
                    end={<Button size="small">Connect</Button>}
                  />
                ))}
              </DirectoryCard>
            </Section>
            <Section title="Status">
              <Card>
                <Line name="Word">
                  <Status tone="ok" word="Running" />
                  <Status tone="warn" word="Expires soon" />
                  <Status tone="bad" word="Failed" />
                  <Status tone="idle" word="Stopped" />
                </Line>
                <Line name="Filled">
                  <Status filled tone="ok" word="Running" />
                  <Status filled tone="warn" word="Expires soon" />
                  <Status filled tone="bad" word="Failed" />
                  <Status filled tone="idle" word="Stopped" />
                </Line>
                <div className={styles.columns}>
                  <Meter label="Memory" value={5.2} max={16} amount="5.2 of 16 GiB" />
                  <Meter label="Disk" value={84} max={100} amount="84 of 100 GB" />
                  <Meter label="Backup" value={97} max={100} amount="97 of 100 GB" />
                </div>
              </Card>
            </Section>
            <Section title="Above the page">
              <Card>
                <Line name="Dialogs">
                  <Button
                    onClick={() => {
                      setOpened('dialog')
                    }}
                  >
                    Ask
                  </Button>
                  <Button
                    onClick={() => {
                      setOpened('danger')
                    }}
                  >
                    Ask about something dangerous
                  </Button>
                  <Button
                    onClick={() => {
                      setOpened('sheet')
                    }}
                  >
                    Open sheet
                  </Button>
                </Line>
                <Line name="Toasts">
                  <Button
                    onClick={() => {
                      toast.done('VM stopped', { undo: nothing })
                    }}
                  >
                    It worked
                  </Button>
                  <Button
                    onClick={() => {
                      toast.failed('web-01 did not stop', 'It did not answer. Try "Stop" instead.')
                    }}
                  >
                    It failed
                  </Button>
                </Line>
              </Card>
            </Section>
            <Section title="Nothing here">
              <EmptyState
                title="No sites yet"
                text="A site gives an app a proper address, for example photos.example.ch."
                action={
                  <Button look="primary" icon="plus">
                    New site
                  </Button>
                }
              />
            </Section>
            <Section title="Loading">
              <SkeletonRows />
            </Section>
          </TabPanel>
          <TabPanel value="data">
            <GalleryData />
          </TabPanel>
        </Tabs>
      </Stage>
      <ConfirmDialog
        open={opened === 'dialog'}
        onClose={close}
        title="Shut down web-01?"
        description="Three people are using it right now."
        confirm="Shut down"
        onConfirm={close}
      />
      <ConfirmDialog
        open={opened === 'danger'}
        onClose={close}
        title="Stop web-01?"
        description="This is like pulling the plug. Unsaved data in the VM is lost."
        confirm="Stop VM"
        destructive
        onConfirm={close}
      />
      <Sheet
        open={opened === 'sheet'}
        onClose={close}
        title="New site"
        description="Which address should lead to which app?"
        actions={
          <>
            <Button size="footer" onClick={close}>
              Cancel
            </Button>
            <Button size="footer" look="primary" onClick={close}>
              Create site
            </Button>
          </>
        }
      >
        <TextField label="Address" code placeholder="photos.example.ch" />
        <Select label="App" options={sizes} value={size} onChange={setSize} />
      </Sheet>
    </Shell>
  )
}
