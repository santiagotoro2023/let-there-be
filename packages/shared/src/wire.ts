// Values that server and browser both need. No schemas here: one of them would bring all of zod into
// the browser.

/** Carries the confirmation of a dangerous action (docs/SECURITY.md section 7). */
export const confirmationHeader = 'x-confirmation'

/** How long the server stays silent at most. Twice as long means that the connection is gone. */
export const heartbeatMs = 20_000

/** Sent when nobody has touched the page for a while. Such requests do not keep a session alive. */
export const idleHeader = 'x-idle'
