import type { HostField } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Disclosure, Select, TextArea, TextField } from '../../ui'
import { readParts, switchValue, writeParts, wrongIn } from './fields'
import styles from './proxmox.module.css'

/** Names of ours for what most people look for. Everything else has the name that Proxmox gives it. */
const titled = [
  'name',
  'hostname',
  'description',
  'tags',
  'cores',
  'sockets',
  'cpulimit',
  'cpuunits',
  'cpu',
  'memory',
  'balloon',
  'swap',
  'ostype',
  'rootfs',
  'mp',
  'scsi',
  'virtio',
  'sata',
  'ide',
  'unused',
  'net',
  'ipconfig',
  'nameserver',
  'searchdomain',
  'ciuser',
  'cipassword',
  'sshkeys',
  'hostpci',
  'usb',
  'vga',
  'audio0',
  'keyboard',
  'onboot',
  'startup',
  'boot',
  'bios',
  'machine',
  'agent',
  'protection',
  'timezone',
  'scsihw',
  'efidisk0',
  'tpmstate0',
] as const

const partTitles = [
  ...(['bridge', 'macaddr', 'hwaddr', 'model', 'tag', 'firewall', 'ip', 'gw', 'ip6'] as const),
  ...(['gw6', 'name', 'size', 'cache', 'discard', 'ssd', 'backup', 'iothread', 'mp'] as const),
  ...([
    'cputype',
    'order',
    'up',
    'down',
    'enabled',
    'host',
    'pcie',
    'current',
    'link_down',
  ] as const),
  ...(['rate', 'mtu', 'file', 'volume', 'ro'] as const),
] as const

/** `net1` is "Network card 1". */
export function useFieldTitle() {
  const { t } = useTranslation()
  return (field: string, key = field): string => {
    const own = titled.find((one) => one === field)
    if (!own) return key
    const number = key.slice(field.length)
    return [t(`machines.fields.${own}`), number].filter(Boolean).join(' ')
  }
}

/** Those that people come for. The others wait behind "All options". */
const common = new Set([
  ...['bridge', 'model', 'macaddr', 'hwaddr', 'tag', 'firewall', 'ip', 'gw', 'ip6', 'gw6', 'name'],
  ...['size', 'cache', 'discard', 'ssd', 'mp', 'backup', 'iothread', 'cputype', 'type', 'order'],
  ...['host', 'mapping', 'pcie', 'enabled', 'up', 'down', 'nesting', 'keyctl', 'fuse', 'current'],
])

interface FieldInputProps {
  field: HostField
  /** Empty: as Proxmox does it by itself. */
  value: string
  onChange: (value: string) => void
  label: string
  /** Its name and description stand above it already. */
  alone?: boolean
  /** Of one of its choices, where the host's own word says too little. */
  wordOf?: (value: string) => string
}

function useWrongWords() {
  const { t } = useTranslation()
  return (field: HostField, value: string): string | undefined => {
    const wrong = wrongIn(field, value)
    if (!wrong) return undefined
    if (wrong !== 'range') return t(`machines.wrong.${wrong}`)
    const { min, max } = field
    if (min !== undefined && max !== undefined) return t('machines.wrong.between', { min, max })
    return max === undefined
      ? t('machines.wrong.least', { min })
      : t('machines.wrong.most', { max })
  }
}

/** Any setting of a machine, as the host describes it. Its words are English, whatever we speak. */
export function FieldInput(props: FieldInputProps) {
  const { field, value, onChange, label, alone, wordOf = (word: string) => word } = props
  const { t } = useTranslation()
  // Nobody has done anything wrong before they have been there.
  const [wasThere, setWasThere] = useState(value !== '')
  const sayWrong = useWrongWords()
  const { type, choices = [], otherwise, text, form, parts = [], secret } = field
  const help = alone ? undefined : text || undefined
  const standard =
    otherwise === undefined
      ? t(field.needed ? 'machines.choose' : 'ui.automatic')
      : t('machines.standard', { value: wordOf(otherwise) })

  if (type === 'list') {
    const lines = value === '' ? [] : value.split('\n')
    if (parts.length === 0) {
      return (
        <TextArea
          {...{ label, value, rows: 3, code: true, autoComplete: 'off', spellCheck: false }}
          help={[help, t('machines.onePerLine')].filter(Boolean).join(' ')}
          onChange={({ target }) => {
            onChange(target.value)
          }}
        />
      )
    }
    const one: HostField = { ...field, type: 'parts', text: '', needed: false }
    const put = (next: readonly string[]) => {
      onChange(next.join('\n'))
    }
    return (
      <fieldset className={styles.several}>
        <legend className={styles.legend}>{label}</legend>
        {help && <p className={styles.explain}>{help}</p>}
        {(lines.length > 0 ? lines : ['']).map((line, at, all) => (
          // They have no name of their own, only their place.
          <div key={at} className={styles.one}>
            <FieldInput
              field={one}
              label={label}
              value={line}
              onChange={(next) => {
                put(all.map((old, place) => (place === at ? next : old)))
              }}
            />
            {all.length > 1 && (
              <Button
                size="small"
                onClick={() => {
                  put(all.filter((_, place) => place !== at))
                }}
              >
                {t('machines.takeAway')}
              </Button>
            )}
          </div>
        ))}
        <Button
          size="small"
          icon="plus"
          disabled={lines.length === 0 || lines.includes('')}
          onClick={() => {
            put([...lines, ''])
          }}
        >
          {t('machines.oneMore')}
        </Button>
      </fieldset>
    )
  }
  if (type === 'parts') {
    const values = readParts(field, value)
    const partTitle = (name: string) => {
      const known = partTitles.find((one) => one === name)
      return known ? t(`machines.parts.${known}`) : name
    }
    const isFront = ({ name, first, needed }: HostField) =>
      Boolean(first) || needed || common.has(name) || values[name] !== undefined
    const input = (part: HostField) => (
      <FieldInput
        key={part.name}
        field={part}
        label={partTitle(part.name)}
        value={values[part.name] ?? ''}
        onChange={(next) => {
          onChange(writeParts(field, { ...values, [part.name]: next }))
        }}
      />
    )
    const front = parts.filter(isFront)
    const rest = parts.filter((part) => !isFront(part))
    return (
      <div className={styles.fields}>
        {front.map(input)}
        {rest.length > 0 && (
          <Disclosure label={t('machines.allOptions')}>
            <div className={styles.fields}>{rest.map(input)}</div>
          </Disclosure>
        )}
      </div>
    )
  }
  if (type === 'switch') {
    const byItself =
      otherwise === undefined
        ? t('ui.automatic')
        : t('machines.standard', {
            value: t(switchValue(otherwise) ? 'machines.on' : 'machines.off'),
          })
    return (
      <Select
        label={label}
        {...(help && { help })}
        value={value === '' ? '' : switchValue(value) ? '1' : '0'}
        onChange={onChange}
        options={[
          { value: '', label: byItself },
          { value: '1', label: t('machines.on') },
          { value: '0', label: t('machines.off') },
        ]}
      />
    )
  }
  if (type === 'choice') {
    // A newer or older word than those in the list still has to be shown.
    const all = value === '' || choices.includes(value) ? choices : [value, ...choices]
    return (
      <Select
        label={label}
        {...(help && { help })}
        value={value}
        onChange={onChange}
        options={[
          { value: '', label: standard },
          ...all.map((choice) => ({ value: choice, label: wordOf(choice) })),
        ]}
      />
    )
  }
  const shared = {
    ...{ label, help, value, autoComplete: 'off', spellCheck: false },
    error: value === '' && !wasThere ? undefined : sayWrong(field, value),
    onBlur: () => {
      setWasThere(true)
    },
    onChange: ({ target }: { target: { value: string } }) => {
      onChange(target.value)
    },
  }
  if (['description', 'sshkeys', 'env', 'data', 'body'].includes(field.name)) {
    const rows = field.name === 'data' ? 14 : 5
    return <TextArea {...shared} code={field.name !== 'description'} rows={rows} />
  }
  return (
    <TextField
      {...shared}
      code
      placeholder={otherwise ?? form}
      {...(secret && { type: 'password', autoComplete: 'new-password' })}
    />
  )
}
