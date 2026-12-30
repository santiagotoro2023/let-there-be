import type { HostField, MachineKind } from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import type { Context } from './machines.ts'

/**
 * The host describes itself every call it knows, for its own help pages. We read it there instead of
 * writing a list of our own: it fits the installed version, and nothing is forgotten.
 */

const described = z.object({
  type: z.string().optional(),
  description: z.string().optional(),
  verbose_description: z.string().optional(),
  enum: z.array(z.coerce.string()).nullish(),
  minimum: z.coerce.number().optional(),
  maximum: z.coerce.number().optional(),
  default: z.union([z.string(), z.number(), z.boolean()]).nullish(),
  default_key: z.coerce.number().optional(),
  optional: z.coerce.number().optional(),
  sensitive: z.coerce.number().optional(),
  typetext: z.string().optional(),
  format: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
  /** Another name for a field, from an older version. */
  alias: z.string().optional(),
  keyAlias: z.string().optional(),
  pattern: z.string().optional(),
  format_description: z.string().optional(),
  title: z.string().optional(),
  /** Of a list: what each value looks like. */
  items: z.object({ format: z.unknown() }).optional().catch(undefined),
})
type Described = z.infer<typeof described>

// One that is described in a way nobody knows yet is still a field, with nothing but its name.
const call = z.object({ parameters: z.unknown() })
/** Most calls have one form. Some have one for each type of thing, `dir` and `nfs` for storages. */
interface Form {
  properties?: Record<string, Described> | undefined
  allOf?: Form[] | undefined
  oneOf?: Form[] | undefined
  'instance-type'?: string | undefined
  /** Which field says of what type it is. */
  'type-property'?: string | undefined
  'type-property-schema'?: Described | undefined
}
const formOf: z.ZodType<Form> = z.object({
  properties: z.record(z.string(), described.catch({})).optional(),
  'instance-type': z.string().optional(),
  'type-property': z.string().optional(),
  'type-property-schema': described.optional().catch(undefined),
  get allOf() {
    return z.array(formOf).optional()
  },
  get oneOf() {
    return z.array(formOf).optional()
  },
})
interface Place {
  path?: string | undefined
  info?: Record<string, unknown> | undefined
  children?: Place[] | undefined
}
const place: z.ZodType<Place> = z.object({
  path: z.string().optional(),
  info: z.record(z.string(), z.unknown()).optional(),
  get children() {
    return z.array(place).optional()
  },
})

const kinds = { boolean: 'switch', integer: 'whole', number: 'number', array: 'list' } as const

/** `[[cputype=]<string>] [,flags=<+FLAG[;-FLAG...]>] [,hidden=<1|0>]`, where that is all it says. */
export function partsIn(typetext: string): HostField[] {
  const found = typetext.matchAll(
    /\[?,?\s?(\[)?([\w-]+)=\]?(?:<([^>]*)>|(\\d\+|\[[^\]]*\](?:\{[^}]*\})?))/g,
  )
  return [...found].map(([, bare, name = '', form, pattern]) => {
    const isSwitch = form === '1|0' || form === '0|1'
    const choices =
      form && /^[\w.]+(\|[\w.]+)+$/.test(form) && !isSwitch ? form.split('|') : undefined
    return {
      ...{ name, text: '', needed: false, secret: false, many: false },
      type: isSwitch
        ? 'switch'
        : choices
          ? 'choice'
          : form === 'integer' || pattern === '\\d+'
            ? 'whole'
            : 'text',
      ...(choices && { choices }),
      ...(bare && { first: true }),
      ...(form !== undefined && !isSwitch && !choices && { form }),
    }
  })
}

function fieldOf(name: string, one: Described): HostField {
  const { typetext, minimum, maximum, items } = one
  const each = z.record(z.string(), z.unknown()).safeParse(items?.format)
  const format = one.format ?? each.data
  const parts =
    typeof format === 'object'
      ? Object.entries(format).flatMap(([part, value]) => {
          const known = described.safeParse(value)
          // Older names for the same thing would only confuse.
          return known.success && known.data.alias === undefined ? [fieldOf(part, known.data)] : []
        })
      : typetext && /[\w-]+=/.test(typetext)
        ? partsIn(typetext)
        : []
  const plain = new Map<string | undefined, HostField['type']>(Object.entries(kinds))
  const type = one.enum
    ? 'choice'
    : parts.length > 0 && one.type !== 'array'
      ? 'parts'
      : (plain.get(one.type) ?? 'text')
  const form = one.format_description ?? (parts.length > 0 ? undefined : typetext)
  return {
    ...{ name: name.replace('[n]', ''), type, many: name.endsWith('[n]') },
    text: (one.verbose_description ?? one.description ?? '').trim(),
    needed: !one.optional,
    secret: Boolean(one.sensitive),
    ...(one.title && { title: one.title }),
    ...(one.enum && { choices: one.enum }),
    ...(minimum !== undefined && { min: minimum }),
    ...(maximum !== undefined && { max: maximum }),
    ...(one.default != null && { otherwise: String(one.default) }),
    // How large it may be is said already.
    ...(form && !/^(<\w+>$|<(integer|number)>)/.test(form) && { form }),
    ...(parts.length > 0 && { parts }),
    ...(one.default_key && { first: true }),
  }
}

/** Every call, as `PUT /nodes/{node}/lxc/{vmid}/config`. */
export type Calls = ReadonlyMap<string, unknown>

/** The part between the first bracket and its end is JSON. Nothing of the rest is ever run. */
export function readCalls(script: string): Calls {
  const start = script.indexOf('[')
  const end = script.indexOf('\n;', start)
  const tree = z.array(place).parse(JSON.parse(script.slice(start, end)))
  const calls = new Map<string, unknown>()
  const walk = (places: readonly Place[]) => {
    for (const { path = '', info = {}, children = [] } of places) {
      for (const [method, about] of Object.entries(info)) calls.set(`${method} ${path}`, about)
      walk(children)
    }
  }
  walk(tree)
  return calls
}

export const fieldsOf = (calls: Calls, name: string): HostField[] => {
  const about = call.safeParse(calls.get(name))
  const found = formOf.safeParse(about.data?.parameters ?? {})
  if (!about.success || !found.success) {
    throw new Problem('unsupported_version', { detail: name }, { cause: found.error })
  }
  const fields = new Map<string, HostField>()
  const gather = ({ properties = {}, allOf = [], oneOf = [], ...form }: Form) => {
    const type = form['instance-type']
    const decides = form['type-property']
    if (decides && !fields.has(decides)) {
      fields.set(decides, fieldOf(decides, form['type-property-schema'] ?? {}))
    }
    for (const [key, one] of Object.entries(properties)) {
      const known = fields.get(key)
      const types = type === undefined ? undefined : [...(known?.types ?? []), type]
      // The same field may have fewer choices for one type than for another. The host has the last word.
      const field = known ?? fieldOf(key, one)
      const choices = [...new Set([...(known?.choices ?? []), ...(one.enum ?? [])])]
      fields.set(key, {
        ...field,
        ...(choices.length > 0 && { choices }),
        ...(types && { types }),
      })
    }
    for (const one of [...allOf, ...oneOf]) gather(one)
  }
  gather(found.data)
  return [...fields.values()]
}

/** Megabytes that only change with a new version. Kept as short as somebody works with them. */
const kept = new Map<string, { at: number; calls: Promise<Calls> }>()
const keepMs = 10 * 60_000

export function callsOf({ http, address, signal }: Pick<Context, 'http' | 'address' | 'signal'>) {
  const now = Date.now()
  for (const [key, { at }] of kept) if (now - at > keepMs) kept.delete(key)
  const known = kept.get(address.href)
  if (known) return known.calls
  const url = new URL(
    `${address.pathname.replace(/\/$/, '')}/pve-docs/api-viewer/apidoc.js`,
    address,
  )
  const calls = (async () => {
    const { status, body } = await http.send(url, { signal })
    if (status !== 200) throw new Problem('unsupported_version', { detail: 'apidoc.js' })
    try {
      return readCalls(body.toString())
    } catch (error) {
      throw new Problem('unsupported_version', { detail: 'apidoc.js' }, { cause: error })
    }
  })()
  kept.set(address.href, { at: now, calls })
  calls.catch(() => kept.delete(address.href))
  return calls
}

/** What only says how to do it, not how the machine is. */
const ways = new Set([
  ...['node', 'vmid', 'digest', 'delete', 'revert', 'force', 'skiplock', 'lock', 'unused'],
  // Older names for `ide2`, `boot` and `sockets`, and what has an action of its own.
  ...['cdrom', 'bootdisk', 'template', 'smp'],
])

export async function machineFields(context: Context, kind: MachineKind): Promise<HostField[]> {
  const type = kind === 'vm' ? 'qemu' : 'lxc'
  const calls = await callsOf(context)
  return (
    fieldsOf(calls, `PUT /nodes/{node}/${type}/{vmid}/config`)
      .filter(({ name }) => !ways.has(name))
      // Every one of them can be taken away again, whatever the host says about this one call.
      .map((field) => ({ ...field, needed: false }))
  )
}
