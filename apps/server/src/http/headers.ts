import { randomBytes } from 'node:crypto'
import { isIP } from 'node:net'

const policy = {
  'default-src': "'none'",
  'script-src': "'self'",
  'worker-src': "'self'",
  'style-src': "'self'",
  'img-src': "'self' blob:",
  'media-src': "'self' blob:",
  'font-src': "'self'",
  'connect-src': "'self'",
  'manifest-src': "'self'",
  'form-action': "'self'",
  'base-uri': "'none'",
  'frame-ancestors': "'none'",
}

/**
 * @param frames Addresses of the embedded apps this person may see.
 * @param nonce Styles with it are accepted, for libraries that bring their own.
 */
export const contentPolicy = (frames: readonly string[] = [], nonce?: string) =>
  [
    ...Object.entries(policy).map(([name, value]) =>
      nonce && name === 'style-src' ? `${name} ${value} 'nonce-${nonce}'` : `${name} ${value}`,
    ),
    `frame-src ${frames.length > 0 ? frames.join(' ') : "'none'"}`,
  ].join('; ')

/** What stands in the page as it was built, where every page that is sent gets its own. */
const placeholder = /(<meta property="csp-nonce" nonce=")[^"]*(")/

/** The page with a number that nobody can guess, and the policy that knows it. */
export function pageWith(html: string, frames: readonly string[]) {
  const nonce = randomBytes(16).toString('base64')
  return {
    body: html.replace(
      placeholder,
      (_all, before: string, after: string) => before + nonce + after,
    ),
    policy: contentPolicy(frames, nonce),
  }
}

/** docs/SECURITY.md section 9. For every answer, also errors. */
export function securityHeaders(origin: URL, host: string | undefined): Record<string, string> {
  const always = {
    'content-security-policy': contentPolicy(),
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
  }
  // Only on the domain name. Port 8443 has a certificate of its own, and a browser that has seen
  // this header would not let anybody past its warning.
  return host === origin.host && !isIP(origin.hostname.replaceAll(/[[\]]/g, ''))
    ? { ...always, 'strict-transport-security': 'max-age=31536000' }
    : always
}

/** Whether a write comes from our own page (docs/SECURITY.md section 5). */
export function isOwnOrigin(sent: string | undefined, own: URL, host: string | undefined): boolean {
  if (!sent) return false
  if (sent === own.origin) return true
  // The emergency entrance is opened by address. A name is not accepted there: anybody can let a
  // name of theirs point to this machine.
  const url = URL.parse(sent)
  return (
    url?.protocol === own.protocol &&
    url.host === host &&
    (isIP(url.hostname.replaceAll(/[[\]]/g, '')) !== 0 || url.hostname === 'localhost')
  )
}
