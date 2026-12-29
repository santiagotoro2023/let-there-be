import { createStore } from '../app/store'

export interface SampleDocument {
  id: string
  title: string
  sender: string
  /** ISO date without a time: a document's date never moves with the time zone. */
  date: string
  type: 'invoice' | 'letter' | 'contract' | 'receipt'
  tags: readonly string[]
  inbox: boolean
  /** What stands on the paper. */
  text: readonly string[]
}

const documents = createStore<readonly SampleDocument[]>([
  {
    id: '241',
    title: 'Stromrechnung Dezember',
    sender: 'Stadtwerke Musterwil',
    date: '2026-12-21',
    type: 'invoice',
    tags: ['Haus'],
    inbox: true,
    text: [
      'Rechnung Nr. 10042',
      'Bezug 1. bis 30. November: 412 kWh',
      'Betrag: CHF 118.40',
      'Zahlbar bis 20. Januar 2027',
    ],
  },
  {
    id: '240',
    title: 'Scan 2026-12-18',
    sender: '',
    date: '2026-12-18',
    type: 'letter',
    tags: [],
    inbox: true,
    text: [
      'Einladung zur Elternversammlung',
      'Donnerstag, 14. Januar 2027, 19:30 Uhr',
      'Aula des Schulhauses Musterwil',
    ],
  },
  {
    id: '239',
    title: 'Quittung Velowerkstatt',
    sender: 'Velo Beispiel',
    date: '2026-12-12',
    type: 'receipt',
    tags: ['Garantie'],
    inbox: true,
    text: [
      'Service gross',
      'Bremsbeläge vorne und hinten',
      'Total: CHF 184.00',
      'Garantie 24 Monate',
    ],
  },
  {
    id: '231',
    title: 'Mietvertrag',
    sender: 'Verwaltung Beispiel AG',
    date: '2024-03-01',
    type: 'contract',
    tags: ['Haus', 'Wichtig'],
    inbox: false,
    text: ['Mietvertrag für Wohnräume', 'Mietbeginn: 1. April 2024', 'Kündigungsfrist: 3 Monate'],
  },
  {
    id: '228',
    title: 'Police Hausrat',
    sender: 'Versicherung Beispiel',
    date: '2026-01-04',
    type: 'contract',
    tags: ['Versicherung'],
    inbox: false,
    text: ['Hausratversicherung', 'Versicherungssumme: CHF 80 000', 'Selbstbehalt: CHF 200'],
  },
])
export const useDocuments = documents.use

export const documentTypes = ['invoice', 'letter', 'contract', 'receipt'] as const

/** Gives back the way to undo it. */
export function changeDocument(id: string, next: Partial<SampleDocument>): () => void {
  const before = documents.get()
  documents.set((all) => all.map((one) => (one.id === id ? { ...one, ...next } : one)))
  return () => {
    documents.set(before)
  }
}

export function removeDocument(id: string): () => void {
  const before = documents.get()
  documents.set((all) => all.filter((one) => one.id !== id))
  return () => {
    documents.set(before)
  }
}

export function addDocument(title: string): string {
  const id = String(Math.max(...documents.get().map((one) => Number(one.id))) + 1)
  documents.set((all) => [
    {
      id,
      title,
      sender: '',
      date: new Date().toISOString().slice(0, 10),
      type: 'letter',
      tags: [],
      inbox: true,
      text: [title],
    },
    ...all,
  ])
  return id
}
