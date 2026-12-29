import { call } from '../../server/api'

/** Leaves the page for the sign-in provider. It sends the browser back to /sign-in/back. */
export async function goToProvider(
  purpose: 'sign-in' | 'link' | 'proof',
  provider: string,
): Promise<void> {
  const { url } = await call<{ url: string }>('POST', `/sso/${purpose}`, { provider })
  window.location.assign(url)
}
