import { z } from 'zod'

/** A console that has just been opened. Whoever asked for it has half a minute to look into it. */
export const openedConsole = z.strictObject({
  /** For `/api/consoles/<token>`. Works once, and only for the same person at the same browser. */
  token: z.string(),
  /** `screen`: what a monitor would show, as VNC. `text`: a terminal. */
  kind: z.enum(['screen', 'text']),
  /** For VNC, which asks for one itself. Made for this one time. */
  password: z.string().nullable(),
})
export type OpenedConsole = z.infer<typeof openedConsole>

/**
 * What a page says over it as text: how large its terminal is. What is typed goes as bytes, and
 * everything that comes back is bytes.
 */
export const consoleSize = z.strictObject({
  columns: z.int().min(2).max(1000),
  rows: z.int().min(2).max(1000),
})
export type ConsoleSize = z.infer<typeof consoleSize>
