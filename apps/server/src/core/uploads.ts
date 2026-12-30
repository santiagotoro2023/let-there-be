import { randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { uploadsIn, type UploadKind } from '@let-there-be/shared'
import { and, eq, gt } from 'drizzle-orm'
import sharp, { type Sharp } from 'sharp'
import { chatMessages, preferences, uploads } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import type { Core } from './core.ts'
import { readDefaults } from './preferences.ts'
import type { Viewer } from './sessions.ts'

/* docs/SECURITY.md section 9. What somebody sends is never given out again: it is drawn anew. */

// Whatever a file calls itself, only these can be opened at all. libvips knows many more formats,
// some of them through libraries that nobody looks after any more.
sharp.block({ operation: ['VipsForeignLoad'] })
sharp.unblock({
  operation: ['Jpeg', 'Png', 'Webp', 'Heif', 'Svg'].map((name) => `VipsForeignLoad${name}Buffer`),
})
// Pictures come rarely. What they needed is given back.
sharp.cache(false)
sharp.concurrency(1)

/** A small file can unpack to something enormous. This is more than any camera takes. */
const mostPixels = 120_000_000
/** Of each kind. Whoever shows a model something does it more often. */
const perHour: Readonly<Record<UploadKind, number>> = { background: 30, icon: 30, chat: 200 }
const mostBackgrounds = 20

const fileOf = (core: Core, id: string): string => join(core.uploadsDir, `${id}.webp`)

const draw = {
  /** Grey, because it is shown in the colours of the accent, like those that come with the app. */
  background: (picture: Sharp) =>
    picture
      .resize(2560, 1600, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#000000' })
      .greyscale()
      .toColourspace('srgb')
      .webp({ quality: 82 }),
  icon: (picture: Sharp) =>
    picture
      .resize(128, 128, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 90 }),
  /** Large enough to read what stands on a photographed letter. Models make it smaller anyway. */
  chat: (picture: Sharp) =>
    picture.resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }),
} as const satisfies Record<UploadKind, (picture: Sharp) => Sharp>

async function drawAnew(sent: Buffer, kind: UploadKind): Promise<Buffer> {
  try {
    const picture = sharp(sent, { limitInputPixels: mostPixels, failOn: 'error' })
    const { format, compression } = await picture.metadata()
    // HEIC comes through the same library as AVIF, and most machines cannot open it.
    if (format === 'heif' && compression !== 'av1') throw new Error('not AVIF')
    // Turned the way the camera was held, which stands in what is thrown away.
    return await draw[kind](picture.autoOrient()).timeout({ seconds: 20 }).toBuffer()
  } catch {
    throw new Problem('invalid', { detail: 'picture' })
  }
}

/** One after the other: many large pictures at once would fill the memory. */
let turn: Promise<unknown> = Promise.resolve()
const inTurn = <Result>(work: () => Promise<Result>): Promise<Result> => {
  const mine = turn.then(work)
  turn = mine.catch(() => undefined)
  return mine
}

export async function keepUpload(
  core: Core,
  viewer: Viewer,
  kind: UploadKind,
  sent: Buffer,
): Promise<string> {
  const { db, now } = core
  const userId = viewer.user.id
  const mine = eq(uploads.userId, userId)
  const hourAgo = new Date(now().getTime() - 60 * 60_000).toISOString()
  const lately = db
    .select({ at: uploads.createdAt })
    .from(uploads)
    .where(and(mine, eq(uploads.kind, kind), gt(uploads.createdAt, hourAgo)))
    .orderBy(uploads.createdAt)
    .all()
  if (lately.length >= perHour[kind]) {
    const again = Date.parse(lately[0]?.at ?? hourAgo) + 60 * 60_000
    throw new Problem('too_many', { retryAfterMs: again - now().getTime() })
  }
  if (kind === 'background' && ownUploads(core, viewer, kind).length >= mostBackgrounds) {
    throw new Problem('conflict', { detail: 'full' })
  }
  const drawn = await inTurn(() => drawAnew(sent, kind))
  const id = randomBytes(16).toString('base64url')
  mkdirSync(core.uploadsDir, { recursive: true, mode: 0o700 })
  await writeFile(fileOf(core, id), drawn, { mode: 0o600, flag: 'wx' })
  db.insert(uploads)
    .values({ id, userId, kind, size: drawn.length, createdAt: now().toISOString() })
    .run()
  return id
}

export const ownUploads = ({ db }: Core, { user }: Viewer, kind: UploadKind): string[] =>
  db
    .select({ id: uploads.id })
    .from(uploads)
    .where(and(eq(uploads.userId, user.id), eq(uploads.kind, kind)))
    .orderBy(uploads.createdAt)
    .all()
    .map(({ id }) => id)

/** Their own, and what an admin has chosen for everyone. */
export function maySeeUpload(core: Core, { user }: Viewer, id: string): boolean {
  const row = core.db.select().from(uploads).where(eq(uploads.id, id)).get()
  return (
    row !== undefined &&
    (row.userId === user.id || uploadsIn(readDefaults(core).preferences).includes(id))
  )
}

export async function readUpload(core: Core, viewer: Viewer, id: string): Promise<Buffer> {
  // The ID is looked up before it becomes part of a path.
  if (!maySeeUpload(core, viewer, id)) throw new Problem('not_found')
  try {
    return await readFile(fileOf(core, id))
  } catch (error) {
    core.log.warn({ err: error }, 'an uploaded picture is missing')
    throw new Problem('not_found')
  }
}

/** As a model gets it: all of them can read JPEG. One whose file is gone is left out. */
export async function pictureForModel(core: Core, id: string): Promise<string[]> {
  try {
    const picture = await readFile(fileOf(core, id))
    const drawn = await inTurn(() =>
      sharp(picture).flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer(),
    )
    return [drawn.toString('base64')]
  } catch (error) {
    core.log.warn({ err: error }, 'a picture of a chat is missing')
    return []
  }
}

function remove(core: Core, id: string): void {
  core.db.delete(uploads).where(eq(uploads.id, id)).run()
  rmSync(fileOf(core, id), { force: true })
}

export function removeUpload(core: Core, viewer: Viewer, id: string): void {
  const row = core.db.select().from(uploads).where(eq(uploads.id, id)).get()
  if (row?.userId !== viewer.user.id) throw new Problem('not_found')
  if (uploadsIn(readDefaults(core).preferences).includes(id)) {
    throw new Problem('conflict', { detail: 'default' })
  }
  remove(core, id)
}

/** Icons that no app has any more, pictures from chats that are gone, pictures of people who are gone, and files without an entry. */
export function tidyUploads(core: Core): void {
  const { db, now } = core
  const inUse = new Set(uploadsIn(readDefaults(core).preferences))
  for (const { document, previous } of db.select().from(preferences).all()) {
    for (const id of [document, previous].flatMap((one) => (one ? uploadsIn(one) : []))) {
      inUse.add(id)
    }
  }
  const shown = db.select({ pictures: chatMessages.pictures }).from(chatMessages).all()
  for (const id of shown.flatMap(({ pictures }) => pictures)) inUse.add(id)
  const yesterday = new Date(now().getTime() - 24 * 60 * 60_000).toISOString()
  const known = new Set<string>()
  for (const { id, userId, kind, createdAt } of db.select().from(uploads).all()) {
    const isKept = inUse.has(id) || (kind === 'background' && userId !== null)
    // Somebody may be choosing right now.
    if (isKept || createdAt > yesterday) known.add(`${id}.webp`)
    else remove(core, id)
  }
  mkdirSync(core.uploadsDir, { recursive: true, mode: 0o700 })
  for (const file of readdirSync(core.uploadsDir)) {
    if (!known.has(file)) rmSync(join(core.uploadsDir, file), { force: true })
  }
}
