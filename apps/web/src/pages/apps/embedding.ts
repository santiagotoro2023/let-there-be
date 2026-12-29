const isNumber = (host: string) => /^[\d.]+$|^\[/.test(host)
/** `example.ch` of `films.example.ch`. */
const family = (host: string) => host.split('.').slice(-2).join('.')

/**
 * Whether a sign-in inside a frame has a chance. Browsers keep the cookies of a page from another
 * place away from it, and nearly every app keeps its sign-in in one.
 */
export function isNear(address: string, own: Pick<Location, 'protocol' | 'hostname'>): boolean {
  const { protocol, hostname } = new URL(address)
  if (protocol !== own.protocol) return false
  if (hostname === own.hostname) return true
  if (isNumber(hostname) || isNumber(own.hostname)) return false
  return hostname.includes('.') && family(hostname) === family(own.hostname)
}
