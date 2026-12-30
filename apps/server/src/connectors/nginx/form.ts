import { portForms, siteForm, type PortForm, type SiteForm } from '@let-there-be/shared'
import { createHash } from 'node:crypto'
import { isIPv6 } from 'node:net'
import type { z } from 'zod'

/**
 * A site as a file of NGINX and back (docs/services/nginx.md). What somebody has filled in stands in the
 * file itself, so it is still there if this app is gone or set up anew.
 */
const first = '# Managed by Let There Be. Changes made here by hand are detected and kept.'
const formLine = '# let-there-be: '
const sumLine = '# sha256: '

const sumOf = (text: string) => createHash('sha256').update(text).digest('hex')

export interface Abilities {
  folder: string
  version: string
  /** The machine has addresses of version 6. Without them NGINX refuses to listen there. */
  ipv6: boolean
}

const atLeast = (version: string, wanted: readonly number[]): boolean => {
  const parts = version.split('.').map((part) => Number.parseInt(part, 10) || 0)
  for (const [at, one] of wanted.entries()) {
    const other = parts[at] ?? 0
    if (other !== one) return other > one
  }
  return true
}

/** Not `$connection_upgrade`: that name stands in many instructions, and twice it would be an error. */
export const common = `${first}
map $http_upgrade $app_connection_upgrade {
    default upgrade;
    ''      '';
}
`

const indent = (text: string, by: string) =>
  text
    .trim()
    .split(/\r?\n/)
    .map((line) => (line.trim() === '' ? '' : by + line.trimEnd()))

function serverOf(form: SiteForm, { folder, version, ipv6 }: Abilities): string[] {
  const { names, target, certificate, forced, allowed, upload, websocket, more } = form
  const host = isIPv6(target.host) ? `[${target.host}]` : target.host
  const listen = (port: number, words = '') => [
    `    listen ${String(port)}${words};`,
    ...(ipv6 ? [`    listen [::]:${String(port)}${words};`] : []),
  ]
  const hasOwnLine = atLeast(version, [1, 25, 1])
  const isApart = certificate !== null && forced
  // There an authority looks whether the name is ours, also if nobody else may come here.
  const authority = [
    '    location ^~ /.well-known/acme-challenge/ {',
    `        root ${folder}/let-there-be/answers;`,
    '        allow all;',
    '    }',
  ]
  return [
    ...(isApart
      ? [
          'server {',
          ...listen(80),
          `    server_name ${names.join(' ')};`,
          '',
          ...authority,
          '',
          '    location / {',
          '        return 301 https://$host$request_uri;',
          '    }',
          '}',
          '',
        ]
      : []),
    'server {',
    ...(isApart ? [] : listen(80)),
    ...(certificate
      ? [
          ...listen(443, hasOwnLine ? ' ssl' : ' ssl http2'),
          ...(hasOwnLine ? ['    http2 on;'] : []),
        ]
      : []),
    `    server_name ${names.join(' ')};`,
    '',
    ...(certificate
      ? [
          `    ssl_certificate     ${quoted(certificate.chain)};`,
          `    ssl_certificate_key ${quoted(certificate.key)};`,
          '    ssl_protocols       TLSv1.2 TLSv1.3;',
          '',
        ]
      : []),
    `    client_max_body_size ${upload === 0 ? '0' : `${String(upload)}m`};`,
    ...(allowed.length > 0
      ? ['', ...allowed.map((one) => `    allow ${one};`), '    deny all;']
      : []),
    ...(isApart ? [] : ['', ...authority]),
    '',
    '    location / {',
    `        proxy_pass ${target.scheme}://${host}:${String(target.port)};`,
    '        proxy_http_version 1.1;',
    '        proxy_set_header Host              $host;',
    '        proxy_set_header X-Real-IP         $remote_addr;',
    // Replaced, not added to: this NGINX is the first one that somebody from outside meets.
    '        proxy_set_header X-Forwarded-For   $remote_addr;',
    '        proxy_set_header X-Forwarded-Proto $scheme;',
    '        proxy_set_header X-Forwarded-Host  $host;',
    ...(websocket
      ? [
          '        proxy_set_header Upgrade           $http_upgrade;',
          '        proxy_set_header Connection        $app_connection_upgrade;',
        ]
      : ["        proxy_set_header Connection        '';"]),
    ...(target.scheme === 'https' ? ['        proxy_ssl_server_name on;'] : []),
    '        proxy_connect_timeout 5s;',
    '        proxy_read_timeout    300s;',
    '        proxy_send_timeout    300s;',
    '    }',
    ...(more.trim() ? ['', ...indent(more, '    ')] : []),
    '}',
    '',
  ]
}

const quoted = (path: string) => (path.includes(' ') ? `"${path}"` : path)

function signed(form: unknown, lines: readonly string[]): string {
  // JSON has no line breaks of its own, so nothing in it can end the comment.
  const rest = `${formLine}${JSON.stringify(form)}\n\n${lines.join('\n')}`
  return `${first}\n${sumLine}${sumOf(rest)}\n${rest}`
}

export const fileOf = (form: SiteForm, abilities: Abilities): string =>
  signed(form, serverOf(form, abilities))

/** What a file of ours was made from, and whether it still is as we wrote it. */
function readAs<Form>(
  schema: z.ZodType<Form>,
  text: string,
): { form: Form; isChanged: boolean } | undefined {
  const [top, sum, ...others] = text.split('\n')
  const line = others.find((one) => one.startsWith(formLine)) ?? ''
  if (top !== first || !sum?.startsWith(sumLine) || !line) return undefined
  let value: unknown
  try {
    value = JSON.parse(line.slice(formLine.length))
  } catch {
    return undefined
  }
  const form = schema.safeParse(value)
  if (!form.success) return undefined
  return {
    form: form.data,
    isChanged: sum.slice(sumLine.length) !== sumOf(others.join('\n')),
  }
}

export const formOf = (text: string) => readAs(siteForm, text)

/** All ports stand in one file, which is read inside of `stream` (docs/services/nginx.md). */
export const portsName = 'let-there-be-ports.conf'
export const portsOf = (text: string) => readAs(portForms, text)

export function portsFileOf(ports: readonly PortForm[], { ipv6 }: Pick<Abilities, 'ipv6'>): string {
  const lines = ports.flatMap(({ name, protocol, port, target, allowed, isOn }) => {
    if (!isOn) return []
    const host = isIPv6(target.host) ? `[${target.host}]` : target.host
    return (['tcp', 'udp'] as const)
      .filter((one) => protocol === one || protocol === 'both')
      .flatMap((one) => {
        // Without `reuseport`, what one client sends over UDP would reach several workers in turn.
        const words = one === 'udp' ? ' udp reuseport' : ' so_keepalive=on'
        return [
          `# ${name}`,
          'server {',
          `    listen ${String(port)}${words};`,
          ...(ipv6 ? [`    listen [::]:${String(port)}${words};`] : []),
          ...(allowed.length > 0
            ? [...allowed.map((from) => `    allow ${from};`), '    deny all;']
            : []),
          `    proxy_pass ${host}:${String(target.port)};`,
          '    proxy_connect_timeout 5s;',
          // A remote desktop may be quiet for long. UDP never says that somebody has gone.
          `    proxy_timeout ${one === 'udp' ? '10m' : '12h'};`,
          '}',
          '',
        ]
      })
  })
  return signed(ports, lines)
}

/** The name of the file, from the first name of the site. `*` cannot stand in one. */
export const fileNameOf = ({ names: [name = 'site'] }: SiteForm) =>
  `let-there-be-${name.replace('*', 'all')}.conf`
