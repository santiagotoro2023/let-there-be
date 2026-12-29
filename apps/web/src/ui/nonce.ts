/**
 * For libraries that bring styles of their own. Without it the browser refuses them, because this
 * app allows no styles that do not come from its own files (docs/SECURITY.md section 9).
 */
export const nonce =
  document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.nonce ?? ''
