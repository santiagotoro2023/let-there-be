import { z } from 'zod'
import { languages } from './session.ts'

/** The groups of the rail, in their order (docs/CATALOGUE.md). */
export const categoryIds = [
  'machines',
  'sites',
  'documents',
  'ai',
  'media',
  'files',
  'network',
  'monitoring',
  'backup',
  'home',
  'notes',
  'money',
  'access',
  'code',
  'talk',
  'other',
] as const
export type Category = (typeof categoryIds)[number]

/** One file in packages/catalogue/apps. */
export const catalogueEntry = z.strictObject({
  id: z.string().regex(/^[a-z\d]+(-[a-z\d]+)*$/),
  /** As the project writes it. */
  name: z.string().min(1).max(40),
  category: z.enum(categoryIds),
  /** What it does, no advertising. */
  summary: z.record(z.enum(languages), z.string().min(1).max(90)),
  website: z.url({ protocol: /^https$/ }),
  /** `tile`: status and link. `simple` and `full`: pages of our own. */
  level: z.enum(['tile', 'simple', 'full']),
  /** Whether a tested recipe exists. */
  install: z.boolean(),
  /** Only as read in the project's documentation. */
  defaultPort: z.int().min(1).max(65535).optional(),
  /** How to recognise it: this path answers with something that contains this. */
  detect: z
    .strictObject({ path: z.string().startsWith('/'), contains: z.string().min(3) })
    .optional(),
})
export type CatalogueEntry = z.infer<typeof catalogueEntry>
