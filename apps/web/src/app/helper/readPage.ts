import type { HelperPage } from '@let-there-be/shared'

/** More would push the question itself out of the memory of a small model. In letters. */
const most = 12_000

/**
 * What stands on the page, as somebody reads it: nothing hidden, and nothing that was typed into a
 * field. Lists beside the page, dialogs and embedded apps are not in it.
 */
export function readPage(name: string, path: string): HelperPage | undefined {
  const stage = document.getElementById('stage')
  if (!stage || !name) return undefined
  const text = stage.innerText.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n')
  return { name: name.slice(0, 200), path, facts: text.trim().slice(0, most) }
}
