import type { App, HostCard, MachineDetails } from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, ConfirmDialog, Row, Section } from '../../ui'
import { actConfirmed, useRead } from '../service'
import type { MachineActions } from './machines'

const useCards = (app: App) =>
  useRead<{ cards: HostCard[] }>(app, 'cards', {}, { every: 30 }).data?.cards ?? []

/** `0000:01:00` is `01:00` everywhere but on very large machines. */
export const placeOf = ({ slot }: HostCard) => slot.replace(/^0000:/, '')

/** What stands under its name: who has it, or what is missing before somebody can have it. */
export function useCardWords() {
  const { t } = useTranslation()
  return (card: HostCard, id?: string) => {
    const state = !card.ready
      ? t('machines.cards.notReady')
      : card.beside.length > 0
        ? t('machines.cards.beside', { devices: card.beside.join(', ') })
        : card.mapping === null
          ? t('machines.cards.unnamed')
          : card.machines.length === 0
            ? t('machines.cards.free')
            : card.machines.some((one) => one.id === id)
              ? t('machines.cards.here')
              : t('machines.cards.taken', { name: card.machines.map((one) => one.name).join(', ') })
    return `${t('machines.cards.slot', { slot: placeOf(card) })}. ${state}`
  }
}

export function useCardName() {
  const { t } = useTranslation()
  return ({ name, code }: HostCard) => name || t('machines.cards.unknown', { code })
}

/** Leads to the line that gives new cards their name. */
function NameIt() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <Button
      size="small"
      onClick={() => void navigate({ to: '/guide/proxmox/$step', params: { step: 'rights' } })}
    >
      {t('machines.cards.name')}
    </Button>
  )
}
const lacksName = (card: HostCard) =>
  card.ready && card.beside.length === 0 && card.mapping === null

/** The cards of the host this machine is on. Without any there is nothing to say. */
export function MachineCards({
  app,
  machine,
  actions: { can, follow },
}: {
  app: App
  machine: MachineDetails
  actions: MachineActions
}) {
  const { t } = useTranslation()
  const { id, name, node, kind, state, lock } = machine
  const words = useCardWords()
  const nameOf = useCardName()
  const cards = useCards(app).filter((one) => one.node === node)
  const [asked, setAsked] = useState<{ card: HostCard; what: 'give' | 'take' }>()
  if (kind !== 'vm' || cards.length === 0) return null
  const has = (card: HostCard) => card.machines.some((one) => one.id === id)
  const isFree = (card: HostCard) =>
    card.ready && card.mapping !== null && card.beside.length + card.machines.length === 0
  const run = ({ card, what }: NonNullable<typeof asked>) => {
    setAsked(undefined)
    const deed = { action: 'machine.card', object: id, ...(machine.protected && { typed: name }) }
    void follow(
      t(`machines.failed.card.${what}`, { name }),
      t(`machines.done.card.${what}`, { name }),
      () => actConfirmed(app, deed, { id, card: what === 'give' ? card.mapping : null }),
    )
  }
  const button = (card: HostCard, what: 'give' | 'take') => (
    <Button
      size="small"
      disabled={lock !== null}
      onClick={() => {
        setAsked({ card, what })
      }}
    >
      {t(`machines.cards.${what}`)}
    </Button>
  )
  return (
    <Section title={t('machines.cards.title')} description={t('machines.cards.text')}>
      <Card>
        {cards.map((card) => (
          <Row
            key={card.slot}
            title={nameOf(card)}
            description={words(card, id)}
            end={
              can('machine.card') &&
              (has(card)
                ? button(card, 'take')
                : isFree(card)
                  ? button(card, 'give')
                  : lacksName(card) && <NameIt />)
            }
          />
        ))}
      </Card>
      {asked && (
        <ConfirmDialog
          open
          onClose={() => {
            setAsked(undefined)
          }}
          title={t(`machines.cards.ask.${asked.what}`, { name })}
          description={[
            t(`machines.cards.askText.${asked.what}`),
            state === 'running' && t('machines.cards.restarts'),
          ]
            .filter(Boolean)
            .join(' ')}
          confirm={t(`machines.cards.${asked.what}`)}
          {...(machine.protected && {
            typed: { text: name, label: t('users.typeName', { name }) },
          })}
          onConfirm={() => {
            run(asked)
          }}
        />
      )}
    </Section>
  )
}

/** All cards of one host, and who has them. */
export function NodeCards({ app, node }: { app: App; node: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const words = useCardWords()
  const nameOf = useCardName()
  const cards = useCards(app).filter((one) => one.node === node)
  if (cards.length === 0) return null
  return (
    <Section title={t('machines.cards.title')} description={t('machines.cards.text')}>
      <Card>
        {cards.map((card) => {
          const [holder] = card.machines
          return (
            <Row
              key={card.slot}
              title={nameOf(card)}
              description={words(card)}
              end={
                holder ? (
                  <Button
                    size="small"
                    onClick={() =>
                      void navigate({
                        to: '/a/$app/$',
                        params: { app: app.id, _splat: `machine/${holder.id}` },
                      })
                    }
                  >
                    {t('machines.cards.open')}
                  </Button>
                ) : (
                  lacksName(card) && <NameIt />
                )
              }
            />
          )
        })}
      </Card>
    </Section>
  )
}
