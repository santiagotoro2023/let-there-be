import { createStore } from '../app/store'

export interface Site {
  /** The name people type. */
  id: string
  scheme: 'http' | 'https'
  host: string
  port: number
  websocket: boolean
  /** MB */
  upload: number
  /** Only from home and the VPN. */
  inside: boolean
  enabled: boolean
  /** Days until the certificate expires. */
  certificate: number
}

const site = (id: string, host: string, port: number, rest: Partial<Site> = {}): Site => ({
  id,
  scheme: 'http',
  host,
  port,
  websocket: true,
  upload: 100,
  inside: true,
  enabled: true,
  certificate: 61,
  ...rest,
})

const sites = createStore<readonly Site[]>([
  site('home.example.ch', '10.0.0.10', 8787),
  site('films.example.ch', '10.0.0.20', 8096),
  site('photos.example.ch', '10.0.0.20', 2283, { upload: 10000 }),
  site('documents.example.ch', '10.0.0.20', 8000, { certificate: 5 }),
  site('chat.example.ch', '10.0.0.20', 11434),
  site('dns.example.ch', '10.0.0.3', 3000, { websocket: false }),
])
export const useSites = sites.use

/** The template of docs/services/nginx.md. */
export function configOf(entry: Site | undefined): string {
  if (!entry) return ''
  const { id, scheme, host, port, websocket, upload, inside, enabled } = entry
  const lines = [
    '# Managed by Let There Be. Changes made here by hand are detected and kept.',
    'server {',
    '    listen 80;',
    `    server_name ${id};`,
    '    return 301 https://$host$request_uri;',
    '}',
    '',
    'server {',
    '    listen 443 ssl;',
    '    http2 on;',
    `    server_name ${id};`,
    '',
    '    ssl_certificate     /etc/ssl/lab/example.ch/fullchain.pem;',
    '    ssl_certificate_key /etc/ssl/lab/example.ch/privkey.pem;',
    '',
    `    client_max_body_size ${String(upload)}m;`,
    '',
    ...(inside ? ['    allow 10.0.0.0/24;', '    allow 10.8.0.0/24;', '    deny  all;', ''] : []),
    '    location / {',
    `        proxy_pass ${scheme}://${host}:${String(port)};`,
    '        proxy_http_version 1.1;',
    '        proxy_set_header Host              $host;',
    '        proxy_set_header X-Real-IP         $remote_addr;',
    '        proxy_set_header X-Forwarded-For   $remote_addr;',
    '        proxy_set_header X-Forwarded-Proto $scheme;',
    '        proxy_set_header X-Forwarded-Host  $host;',
    ...(websocket
      ? [
          '        proxy_set_header Upgrade           $http_upgrade;',
          '        proxy_set_header Connection        $app_connection_upgrade;',
        ]
      : []),
    '    }',
    '}',
  ]
  return (enabled ? lines : lines.map((line) => (line ? `# ${line}` : line))).join('\n')
}

/** One change on its way through the procedure of docs/AGENT.md. */
export interface Change {
  id: string
  before: Site | undefined
  after: Site | undefined
  phase: 'testing' | 'tested' | 'refused' | 'applying' | 'countdown' | 'kept' | 'rolledBack'
  /** Line NGINX complains about. */
  line?: number
  /** When it rolls back by itself, in milliseconds. */
  until?: number
}

export const countdownSeconds = 60

const change = createStore<Change | undefined>(undefined)
export const useChange = change.use

const put = (id: string, next: Site | undefined): void => {
  sites.set((all) => {
    const place = all.findIndex((one) => one.id === id)
    if (!next) return all.filter((one) => one.id !== id)
    return place < 0 ? [...all, next] : all.map((one) => (one.id === id ? next : one))
  })
}

let waiting = 0
const move = (phase: Change['phase'], rest: Partial<Change> = {}): void => {
  change.set((now) => now && { ...now, ...rest, phase })
}

/** While one change waits for its answer, there is no second one: its way back would be lost. */
export const isBusy = (now: Change | undefined): boolean =>
  now?.phase === 'applying' || now?.phase === 'countdown'

/** Writes nothing. Shows the difference and lets NGINX test it. */
export function propose(id: string, before: Site | undefined, after: Site | undefined): void {
  if (isBusy(change.get())) return
  window.clearTimeout(waiting)
  change.set({ id, before, after, phase: 'testing' })
  waiting = window.setTimeout(() => {
    // In the prototype, NGINX does not know hosts that end in .invalid.
    if (after?.host.endsWith('.invalid')) {
      const line =
        configOf(after)
          .split('\n')
          .findIndex((text) => text.includes('proxy_pass')) + 1
      move('refused', { line })
    } else move('tested')
  }, 1200)
}

export function apply(): void {
  const now = change.get()
  if (now?.phase !== 'tested') return
  move('applying')
  waiting = window.setTimeout(() => {
    put(now.id, now.after)
    move('countdown', { until: Date.now() + countdownSeconds * 1000 })
    // The agent does this by itself, also when nobody looks any more.
    waiting = window.setTimeout(rollBack, countdownSeconds * 1000)
  }, 1200)
}

export function keep(): void {
  if (change.get()?.phase !== 'countdown') return
  window.clearTimeout(waiting)
  move('kept')
}

export function rollBack(): void {
  const now = change.get()
  if (now?.phase !== 'countdown') return
  window.clearTimeout(waiting)
  put(now.id, now.before)
  move('rolledBack')
}

export function forget(): void {
  if (isBusy(change.get())) return
  window.clearTimeout(waiting)
  change.set(undefined)
}
