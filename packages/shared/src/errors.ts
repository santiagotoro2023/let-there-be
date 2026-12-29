import { z } from 'zod'

/** The browser turns these into sentences. The server never sends finished ones. */
export const errorCodes = [
  'unreachable',
  /** It answers, but could not do it. `detail` has its own words. */
  'refused',
  'credential_rejected',
  'forbidden',
  'certificate_changed',
  /** Nobody has confirmed it yet, and no known authority vouches for it. */
  'certificate_unknown',
  'not_found',
  'conflict',
  'invalid',
  'timeout',
  'unsupported_version',
  'internal',
  'signed_out',
  /** Name, password or code are wrong. Never says which. */
  'wrong',
  'too_many',
] as const
export type ErrorCode = (typeof errorCodes)[number]

export const apiError = z.strictObject({
  code: z.enum(errorCodes),
  connectionId: z.string().optional(),
  /** For `forbidden`, in the service's words. */
  permission: z.string().optional(),
  /** For `invalid`: the field. Otherwise the service's own message, without credentials. */
  detail: z.string().optional(),
  retryAfterMs: z.number().int().nonnegative().optional(),
})
export type ApiError = z.infer<typeof apiError>
