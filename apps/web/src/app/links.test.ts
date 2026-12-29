import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const files = globSync('**/*.tsx', { cwd: root }).map((name) => ({
  name,
  text: readFileSync(join(root, name), 'utf8'),
}))
const elements = (pattern: RegExp) =>
  files.flatMap(({ name, text }) => [...text.matchAll(pattern)].map(([element]) => [name, element]))

describe('SECURITY 8: what leads to other pages', () => {
  it('does not hand them our window, nor tell where somebody comes from', () => {
    const links = elements(/<(a|Link)\s[^<]*?target="_blank"[^<]*?>/g)
    expect(links.length).toBeGreaterThan(3)
    expect(links.filter(([, link]) => !link?.includes('rel="noopener noreferrer"'))).toEqual([])
    const windows = elements(/window\.open\([^)]*\)/g)
    expect(windows.length).toBeGreaterThan(1)
    // It takes the way back with it as well.
    expect(windows.filter(([, call]) => !call?.includes("'_blank', 'noreferrer'"))).toEqual([])
  })

  it('stays in its frame: no leading the whole window elsewhere, no foreign dialogs', () => {
    const allowed = 'allow-scripts allow-same-origin allow-forms allow-popups allow-downloads'
    const frames = elements(/<iframe\s[^<]*?>/g)
    expect(frames).toHaveLength(1)
    expect(frames[0]?.[1]).toContain(`sandbox="${allowed}"`)
  })

  it('is never drawn as HTML that somebody else has written', () => {
    expect(elements(/dangerouslySetInnerHTML|\.innerHTML\s*=/g)).toEqual([])
  })
})
