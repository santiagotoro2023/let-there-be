import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { catalogueEntry, type CatalogueEntry } from '@let-there-be/shared'

const folder = join(import.meta.dirname, '../../../../packages/catalogue/apps')

/** Every app somebody can add, by name. A file that is wrong stops the start, not the page later. */
export const readCatalogue = (from = folder): CatalogueEntry[] =>
  readdirSync(from)
    .map((file) => {
      const entry = catalogueEntry.parse(JSON.parse(readFileSync(join(from, file), 'utf8')))
      if (file !== `${entry.id}.json`) throw new Error(`${file} calls itself ${entry.id}`)
      return entry
    })
    .sort((one, other) => one.name.localeCompare(other.name, 'en'))
