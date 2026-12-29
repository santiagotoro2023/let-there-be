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

export const pictureUrl = (id: PictureId): string => fileOf(id)
export const thumbnailUrl = (id: PictureId): string => fileOf(`${id}-small`)
