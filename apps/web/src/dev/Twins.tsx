import { useParams } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { BarStage, ListPanel, Rail, Shell, Stage, StatusChip, type RailEntry } from '../app/shell'
import { accentOf } from '../app/preferences'
import { accents } from '../art/accent'
import { pictureIds } from '../art/pictures'
import { Thumbnail } from '../art/Thumbnail'
import {
  Button,
  Card,
  ChoiceTiles,
  Composer,
  DirectoryCard,
  EmptyState,
  IconButton,
  LinkButton,
  LogoTile,
  Notice,
  PanelCard,
  PictureStrip,
  Row,
  SearchField,
  Section,
  Segmented,
  Swatches,
  Switch,
  Tabs,
  type IconName,
} from '../ui'
import styles from './Twins.module.css'

/*
 * The six reference screens, rebuilt from our components with text of our own (docs/PHASES.md,
 * phase 1, point 5). `node scripts/twins.mjs` lays them over the originals and measures.
 */

const nothing = () => undefined

const entry =
  (active: string) =>
  (icon: IconName): RailEntry => ({
    id: icon,
    label: icon,
    icon,
    render: <button type="button" aria-current={icon === active ? 'page' : undefined} />,
    open: nothing,
  })

function Window({ active, children }: { active: string; children: ReactNode }) {
  return (
    <Shell
      background="figure"
      accent={accentOf('violet').fill}
      rail={
        <Rail
          home={<a href="/dev/twins/1" />}
          main={(['message', 'robot', 'shapes', 'plug', 'file', 'clock', 'inbox'] as const).map(
            entry(active),
          )}
          foot={(['bell', 'gear'] as const).map(entry(active))}
        />
      }
      status={
        <>
          <StatusChip icon="folder">Home</StatusChip>
          <StatusChip icon="clock">2 tasks</StatusChip>
          <StatusChip icon="shield">Tunnel</StatusChip>
          <StatusChip>0.1.0</StatusChip>
        </>
      }
    >
      {children}
    </Shell>
  )
}

function Chats() {
  return (
    <Window active="message">
      <ListPanel
        title="Talks"
        tools={
          <>
            <IconButton icon="filter" label="Filter" look="panel" />
            <IconButton icon="search" label="Search" look="panel" />
          </>
        }
        action={{ label: 'New talk', icon: 'message', keys: ['Alt', 'N'], onSelect: nothing }}
      >
        <p className={styles.label}>Models</p>
        <p className={styles.place}>This house</p>
        <PanelCard
          title="Workshop"
          second="14 talks"
          lead={<LogoTile name="Workshop" size="small" />}
          link={<a href="#one" aria-current="page" />}
        />
        <PanelCard
          title="Garden"
          second="3 talks"
          lead={<LogoTile name="Garden" size="small" />}
          link={<a href="#two" />}
        />
      </ListPanel>
      <BarStage
        title="Talks"
        bar={
          <>
            <span className={styles.tab}>Watering plan</span>
            <IconButton icon="plus" label="New tab" />
            <span className={styles.space} />
            <IconButton icon="layout" label="Side" look="secondary" />
          </>
        }
      >
        <div className={styles.chat}>
          <p className={styles.prompt}>When should the tomatoes get water in a hot week?</p>
          <Composer
            label="Message"
            placeholder="And how much for the ones on the balcony?"
            sendLabel="Send"
            draft="twins"
            onSend={() => Promise.resolve(true)}
            start={<IconButton icon="plus" label="Attach" />}
            end={
              <Button look="quiet" size="small">
                Small model
              </Button>
            }
          />
        </div>
      </BarStage>
    </Window>
  )
}

function Agents() {
  return (
    <Window active="robot">
      <Stage
        title="Helpers"
        description="Every helper in this house and in the garden. Open one to see and change what it does."
        actions={
          <>
            <Button icon="folder">Add group</Button>
            <Button icon="download">Load from a file</Button>
            <Button icon="plus">New helper</Button>
          </>
        }
      >
        <Section title="Your helpers" count={1}>
          <DirectoryCard>
            <Row
              tile={<LogoTile name="Watering" size="large" />}
              title="Watering"
              description="Runs in the shed"
              onClick={nothing}
            />
          </DirectoryCard>
        </Section>
        <Section title="All helpers">
          <DirectoryCard>
            <Row
              title="Accounts and keys"
              description="Used by all helpers. Changed in the settings."
              end={<LinkButton>Open settings</LinkButton>}
              wide
            />
          </DirectoryCard>
        </Section>
      </Stage>
    </Window>
  )
}

const directory: [string, string[]][] = [
  ['Garden', ['Beds', 'Trees', 'Pots', 'Lawn', 'Hedge', 'Pond']],
  ['Often used', ['Shed', 'Tools', 'Seeds', 'Compost']],
  ['House', ['Kitchen']],
]

function Connections() {
  return (
    <Window active="plug">
      <Stage
        title="Places"
        description="Connect the places you already look after. Each one keeps its own calendar, and you choose who may see it."
      >
        <Tabs
          label="Places"
          value="all"
          onChange={nothing}
          tabs={[
            { value: 'all', label: 'All', count: 0 },
            { value: 'shared', label: 'Shared', count: 1 },
          ]}
          end={
            <>
              <div style={{ width: 352 }}>
                <SearchField label="Search places" value="" onSearch={nothing} />
              </div>
              <Button look="filled" icon="filter">
                Filters
              </Button>
              <Button look="filled" icon="plus">
                Add a place
              </Button>
            </>
          }
          panel="all"
        >
          {directory.map(([title, names]) => (
            <Section key={title} title={title} action={<LinkButton>See all 7</LinkButton>}>
              <DirectoryCard>
                {names.map((name) => (
                  <Row
                    key={name}
                    tile={<LogoTile name={name} size="large" />}
                    title={name}
                    description="What grows there and when"
                    end={
                      <Button look="filled" size="small">
                        Connect
                      </Button>
                    }
                  />
                ))}
              </DirectoryCard>
            </Section>
          ))}
        </Tabs>
      </Stage>
    </Window>
  )
}

function Settings() {
  const row = (icon: IconName, title: string, description: string) => (
    <Row icon={icon} title={title} description={description} onClick={nothing} />
  )
  return (
    <Window active="gear">
      <Stage
        width="settings"
        title="Settings"
        description="How the garden is looked after, for every bed. Settings for one bed are on its page."
        actions={
          <div style={{ width: 288 }}>
            <SearchField label="Search settings" value="" onSearch={nothing} keys={['Ctrl', 'K']} />
          </div>
        }
      >
        <Notice
          title="These settings apply to every bed"
          text="Each bed also has settings of its own: its soil, its plants, its water, and when somebody has to look at it before anything is done there. They are on the page of the bed."
          actions={
            <>
              <Button look="quiet" size="small">
                Got it
              </Button>
              <Button size="small">Open the beds</Button>
            </>
          }
        />
        <Section
          title="People and data"
          description="Who helps, and what was done in earlier years."
        >
          <Card>
            {row('users', 'People', 'Who may come in and when')}
            {row('chart', 'Water', 'How much was used, by month and by bed')}
            {row('archive', 'Earlier years', 'What grew where')}
            {row('upload', 'Export', 'Take everything along to another garden')}
          </Card>
        </Section>
        <Section title="Plants" description="What is planted, in which order, and what comes next.">
          <Card>
            {row('cpu', 'Rotation', 'Which plant follows which')}
            {row('zap', 'Fertiliser', 'What is used, and how often.')}
          </Card>
        </Section>
        <Section title="Look" description="What the plan looks like.">
          <Card>
            {row('colors-swatch', 'Appearance', 'Colours, size of the text, language')}
            {row('bell', 'Alerts', 'When you want to hear about it')}
          </Card>
        </Section>
      </Stage>
    </Window>
  )
}

const three = ['Default', 'Compact', 'Extra compact'].map((label) => ({
  value: label.toLowerCase(),
  label,
  preview: <span className={styles.preview} />,
}))

function Appearance() {
  const note = <span className={styles.note}>Kept in this browser</span>
  return (
    <Window active="gear">
      <Stage
        width="choices"
        title="Appearance"
        description="How the plan looks. Everything else is under Advanced."
      >
        <SearchField label="Search appearance" value="" onSearch={nothing} keys={[]} />
        <Section title="Theme" action={note}>
          <Card>
            <Row
              title="Text"
              description="How large the letters are."
              end={
                <ChoiceTiles
                  label="Text"
                  value="extra compact"
                  onChange={nothing}
                  options={three}
                />
              }
            />
            <Row
              title="Accent"
              description="The colour of buttons and of what is chosen."
              end={
                <Swatches
                  label="Accent"
                  value="violet"
                  onChange={nothing}
                  options={Object.entries(accents).map(([value, { fill }]) => ({
                    value,
                    label: value,
                    color: fill,
                  }))}
                  own={{ label: 'Own colour' }}
                />
              }
            />
            <Row
              title="Density"
              description="How much room a row takes."
              end={
                <ChoiceTiles label="Density" value="default" onChange={nothing} options={three} />
              }
            />
          </Card>
        </Section>
        <Section title="Background">
          <PictureStrip
            label="Background"
            value="none"
            onChange={nothing}
            options={[
              { value: 'none', label: 'No picture' },
              ...pictureIds.map((id) => ({
                value: id,
                label: id,
                picture: <Thumbnail id={id} accent={accentOf('violet').fill} />,
              })),
            ]}
            backLabel="Back"
            onwardLabel="Onward"
          />
        </Section>
        <Section title="Reading" action={note}>
          <Card>
            <Row
              title="Level"
              description="Changes what is shown, not what can be done."
              end={
                <Segmented
                  label="Level"
                  value="advanced"
                  onChange={nothing}
                  options={[
                    { value: 'simple', label: 'Simple' },
                    { value: 'advanced', label: 'Advanced' },
                  ]}
                />
              }
            />
            <Row
              title="Grain"
              description="Fine texture on the sidebar and the list."
              end={<Switch label="Grain" checked onChange={nothing} />}
            />
            <Row
              title="Names"
              description="Shows the names in the sidebar beside their icons."
              end={<Switch label="Names" checked onChange={nothing} />}
            />
          </Card>
        </Section>
      </Stage>
    </Window>
  )
}

function Empty() {
  return (
    <Window active="clock">
      <Stage title="Calendar">
        <EmptyState
          title="No dates yet"
          text="Something can be done by itself at the times you choose, and you get to read how it went."
          action={
            <Button look="primary" icon="plus">
              New date
            </Button>
          }
        />
      </Stage>
    </Window>
  )
}

const twins: Record<string, () => ReactNode> = {
  '1': Chats,
  '2': Agents,
  '3': Connections,
  '4': Settings,
  '5': Appearance,
  '6': Empty,
}

export function Twins() {
  const { number } = useParams({ strict: false })
  const Twin = twins[number ?? '1'] ?? Chats
  return <Twin />
}
