/** The background pictures that come with the app, in the order in which they are offered. */
export const pictureIds = [
  'figure',
  'wings',
  'nave',
  'colonnade',
  'armour',
  'helmet',
  'hand',
  'sword',
  'rider',
] as const

export type PictureId = (typeof pictureIds)[number]

const files = import.meta.glob<string>('./pictures/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

function fileOf(name: string): string {
  const url = files[`./pictures/${name}.webp`]
  if (!url) throw new Error(`No picture called ${name}`)
  return url
}

/** One that somebody has uploaded. */
export type OwnPicture = `upload:${string}`
export type Picture = PictureId | OwnPicture
export type Background = Picture | 'none' | 'daily'

export const isOwnPicture = (id: string): id is OwnPicture => /^upload:[\w-]{22}$/.test(id)
const uploadUrl = (id: OwnPicture): string => `/api/uploads/${id.slice('upload:'.length)}`

/** Which picture that is today. By the day of the person, not of the server. */
export function pictureOf(background: Background, now = new Date()): Picture | undefined {
  if (background === 'none') return undefined
  if (background !== 'daily') return background
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000)
  return pictureIds[day % pictureIds.length]
}

export const pictureUrl = (id: Picture): string => (isOwnPicture(id) ? uploadUrl(id) : fileOf(id))
export const thumbnailUrl = (id: Picture): string =>
  isOwnPicture(id) ? uploadUrl(id) : fileOf(`${id}-small`)
