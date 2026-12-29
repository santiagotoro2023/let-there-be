import type { Category } from '@let-there-be/shared'
import type { IconName } from '../ui'

/** The groups of the rail, in their order (docs/CATALOGUE.md). The key follows "g". */
export const categories = {
  machines: { icon: 'server', key: 'm' },
  sites: { icon: 'globe', key: 's' },
  documents: { icon: 'file-text', key: 'd' },
  ai: { icon: 'message-text', key: 'c' },
  media: { icon: 'video', key: 'e' },
  files: { icon: 'folder', key: 'f' },
  network: { icon: 'shield', key: 'n' },
  monitoring: { icon: 'chart', key: 'o' },
  backup: { icon: 'save', key: 'b' },
  home: { icon: 'lightbulb', key: 'w' },
  notes: { icon: 'book-open', key: 'r' },
  money: { icon: 'wallet', key: 'y' },
  access: { icon: 'lock', key: 'p' },
  code: { icon: 'code', key: 'k' },
  talk: { icon: 'mail', key: 't' },
  other: { icon: 'grid-3x3', key: 'x' },
} as const satisfies Record<Category, { icon: IconName; key: string }>

export type { Category }
export const categoryIds = Object.keys(categories) as Category[]
