import {
  defaultHelper,
  defaultNetworks,
  helperSettings,
  helperTrial,
  networks,
} from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { settings } from '../db/schema.ts'
import type { Core } from './core.ts'

interface Setting<Schema extends z.ZodType> {
  key: string
  schema: Schema
  fallback: z.output<Schema>
}
export const defineSetting = <Schema extends z.ZodType>(setting: Setting<Schema>) => setting

/** Settings of the whole installation. Those of a person are in `preferences`. */
export const networkSettings = defineSetting({
  key: 'networks',
  schema: networks,
  fallback: defaultNetworks,
})

/** `away`: looked up when the model was chosen. */
export const helperSetting = defineSetting({
  key: 'helper',
  schema: helperSettings.extend({ away: z.string().nullable() }),
  fallback: { ...defaultHelper, away: null },
})
export const helperTried = defineSetting({
  key: 'helper.tried',
  schema: helperTrial.nullable(),
  fallback: null,
})

export function getSetting<Schema extends z.ZodType>(
  { db }: Pick<Core, 'db'>,
  { key, schema, fallback }: Setting<Schema>,
): z.output<Schema> {
  const row = db.select().from(settings).where(eq(settings.key, key)).get()
  return row ? schema.parse(row.value) : fallback
}

export function setSetting<Schema extends z.ZodType>(
  { db }: Pick<Core, 'db'>,
  { key, schema }: Setting<Schema>,
  next: z.input<Schema>,
): void {
  const value = schema.parse(next)
  db.insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run()
}
