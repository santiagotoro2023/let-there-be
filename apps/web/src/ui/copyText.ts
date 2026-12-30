/**
 * Copies a text. Browsers offer `navigator.clipboard` only over HTTPS and on localhost, and right
 * after the installation the app is opened by its IP address without a certificate.
 */
export function copyText(text: string): Promise<void> {
  // The types promise it everywhere.
  const clipboard = navigator.clipboard as Clipboard | undefined
  // A browser may still refuse it, and then the old way often works.
  return clipboard ? clipboard.writeText(text).catch(() => copySelected(text)) : copySelected(text)
}

function copySelected(text: string): Promise<void> {
  const before = document.activeElement
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.className = 'visuallyHidden'
  // An open dialog takes the focus back from everything outside of it.
  ;(before?.closest('[role="dialog"], [role="alertdialog"]') ?? document.body).append(field)
  field.select()
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the only way without a certificate
  const copied = document.execCommand('copy')
  field.remove()
  if (before instanceof HTMLElement) before.focus()
  return copied ? Promise.resolve() : Promise.reject(new Error('The browser did not copy.'))
}
