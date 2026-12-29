import { createStore } from '../app/store'

export type Part =
  | { kind: 'text'; text: string }
  | { kind: 'code'; language: string; code: string }
  /** What the helper read, as one quiet line. */
  | { kind: 'tool'; text: string }
  /** What the helper wants to do. Only a click runs it. */
  | { kind: 'proposal'; id: string; title: string; text: string; button: string; run: () => void }

export interface Message {
  id: number
  from: 'person' | 'model'
  parts: readonly Part[]
  /** Still being written. */
  writing?: boolean
}
export interface Chat {
  id: string
  title: string
  messages: readonly Message[]
}

const chats = createStore<readonly Chat[]>([
  {
    id: 'backup',
    title: 'Folder backup with rsync',
    messages: [
      {
        id: 1,
        from: 'person',
        parts: [
          {
            kind: 'text',
            text: 'How do I copy a folder to another machine, but only what changed?',
          },
        ],
      },
      {
        id: 2,
        from: 'model',
        parts: [
          {
            kind: 'text',
            text: 'Use rsync. It compares both sides and only sends the difference.',
          },
          {
            kind: 'code',
            language: 'shell',
            code: 'rsync -av --delete ~/photos/ 10.0.0.20:/data/photos/',
          },
          {
            kind: 'text',
            text: '--delete also removes files on the other side that are gone here. Try it with --dry-run first: it then only lists what it would do.',
          },
        ],
      },
    ],
  },
  {
    id: 'soup',
    title: 'Soup for six',
    messages: [
      {
        id: 1,
        from: 'person',
        parts: [
          { kind: 'text', text: 'What soup can I make from pumpkin and carrots for six people?' },
        ],
      },
      {
        id: 2,
        from: 'model',
        parts: [
          {
            kind: 'text',
            text: 'About 1.2 kg of pumpkin, 400 g of carrots, two onions and 1.5 litres of stock. Fry the onions, add everything else, cook for 25 minutes and blend it.',
          },
        ],
      },
    ],
  },
])
export const useChats = chats.use
/** The helper's conversation. It goes along from page to page. */
export const helperChat = 'helper'

const waiting = new Map<string, number>()

const change = (id: string, next: (chat: Chat) => Chat): void => {
  chats.set((all) => all.map((chat) => (chat.id === id ? next(chat) : chat)))
}

const last = (chat: Chat, next: (message: Message) => Message): Chat => ({
  ...chat,
  messages: chat.messages.map((message, index) =>
    index === chat.messages.length - 1 ? next(message) : message,
  ),
})

export function stopWriting(id: string): void {
  window.clearTimeout(waiting.get(id))
  change(id, (chat) => last(chat, (message) => ({ ...message, writing: false })))
}

/** Adds the question and writes the answer word by word, as a model would. */
export function ask(id: string, question: string, answer: readonly Part[], title: string): void {
  if (!chats.get().some((chat) => chat.id === id)) {
    chats.set((all) => [{ id, title, messages: [] }, ...all])
  }
  change(id, (chat) => {
    const count = chat.messages.length
    return {
      ...chat,
      messages: [
        ...chat.messages,
        { id: count + 1, from: 'person', parts: [{ kind: 'text', text: question }] },
        { id: count + 2, from: 'model', parts: [], writing: true },
      ],
    }
  })
  const write = (part: number, words: number) => {
    const current = answer[part]
    if (!current) {
      stopWriting(id)
      return
    }
    const all = current.kind === 'text' ? current.text.split(' ') : []
    const shown: Part =
      current.kind === 'text' ? { kind: 'text', text: all.slice(0, words).join(' ') } : current
    change(id, (chat) =>
      last(chat, (message) => ({ ...message, parts: [...answer.slice(0, part), shown] })),
    )
    const finished = words >= all.length
    waiting.set(
      id,
      window.setTimeout(
        () => {
          write(finished ? part + 1 : part, finished ? 1 : words + 1)
        },
        current.kind === 'text' ? 45 : 500,
      ),
    )
  }
  waiting.set(
    id,
    window.setTimeout(() => {
      write(0, 1)
    }, 400),
  )
}

export const renameChat = (id: string, title: string): void => {
  change(id, (chat) => ({ ...chat, title }))
}

/** Gives back the way to undo it. */
export function deleteChat(id: string): () => void {
  stopWriting(id)
  const before = chats.get()
  chats.set((all) => all.filter((chat) => chat.id !== id))
  return () => {
    chats.set(before)
  }
}
