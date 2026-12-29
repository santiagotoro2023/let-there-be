import { z } from 'zod'

/**
 * What the server says by itself, on one stream per browser tab. It never sends the news, only
 * where to ask for them: the answer then goes through the same rights as always. When the session
 * ends, so does the stream.
 */
export const liveMessage = z.discriminatedUnion('type', [
  /** Once, at the beginning. Whatever was missed before has to be asked for again. */
  z.strictObject({ type: z.literal('hello') }),
  z.strictObject({ type: z.literal('changed'), paths: z.array(z.string()) }),
])
export type LiveMessage = z.infer<typeof liveMessage>

/** How long the server stays silent at most. Twice as long means that the connection is gone. */
export const heartbeatMs = 20_000

/** Sent when nobody has touched the page for a while. Such requests do not keep a session alive. */
export const idleHeader = 'x-idle'
