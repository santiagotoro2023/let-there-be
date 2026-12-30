import type { PortForm, WebSite } from '@let-there-be/shared'
import { expect, it } from 'vitest'
import { isDoor, newPort, portDraftOf, portFormOf, portMistakes, presets } from './portDraft'

const desktop: PortForm = {
  ...{ name: 'Desktop', protocol: 'both', port: 3389, allowed: [], isOn: true },
  target: { host: '192.168.1.50', port: 3389 },
}
const about = { others: [desktop], sites: [{ listen: ['80', '[::]:443 ssl'] } as WebSite] }
const nobody = { others: [], sites: [] }

it('comes back as it was filled in', () => {
  const chosen = { ...desktop, allowed: ['192.168.1.0/24', '10.0.0.5'] }
  for (const form of [desktop, chosen]) {
    expect(portFormOf(portDraftOf(form, ['192.168.1.0/24']), nobody)).toEqual(form)
  }
})

it('takes no port twice, also not one of the sites', () => {
  const draft = { ...newPort([]), ...presets.rdp, host: 'desktop.lan' }
  expect(portMistakes(draft, about).port).toBe('taken')
  expect(portMistakes({ ...draft, protocol: 'udp' }, about).port).toBe('taken')
  for (const port of [80, 443]) {
    expect(portMistakes({ ...draft, port }, about).port).toBe('sites')
    // A site does not speak UDP.
    expect(portMistakes({ ...draft, port, protocol: 'udp' }, about).port).toBeUndefined()
  }
  expect(portFormOf(draft, about)).toBeUndefined()
  expect(portFormOf(draft, nobody)).toMatchObject({ port: 3389, protocol: 'both' })
})

it('is not ready while something is missing or wrong', () => {
  const draft = { ...newPort([]), ...presets.ssh, host: '192.168.1.5' }
  for (const change of [
    ...[{ name: ' ' }, { host: '' }, { host: 'not a name' }, { port: null }, { targetPort: null }],
    // Nobody at all could come in then.
    ...[{ access: 'chosen' as const }, { access: 'chosen' as const, allowed: 'nowhere' }],
  ]) {
    expect(portFormOf({ ...draft, ...change }, nobody)).toBeUndefined()
  }
})

it('knows what strangers try to get into', () => {
  expect(isDoor({ ...newPort([]), ...presets.rdp })).toBe(true)
  // The number outside hides nothing.
  expect(isDoor({ ...newPort([]), ...presets.ssh })).toBe(true)
  expect(isDoor({ ...newPort([]), ...presets.rdp, access: 'chosen' })).toBe(false)
  expect(isDoor({ ...newPort([]), ...presets.minecraft })).toBe(false)
})
