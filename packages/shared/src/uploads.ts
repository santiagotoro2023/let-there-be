import { z } from 'zod'

export const uploadKinds = ['background', 'icon', 'chat'] as const
export const uploadKind = z.enum(uploadKinds)
export type UploadKind = z.infer<typeof uploadKind>

/** 128 bits of chance, so nobody finds a picture by trying. */
export const uploadId = z.string().regex(/^[\w-]{22}$/)
/** How the settings name one, so that it cannot be mistaken for something that comes with the app. */
export const uploadName = z.string().regex(/^upload:[\w-]{22}$/)
