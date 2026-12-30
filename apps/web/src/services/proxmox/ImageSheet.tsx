import type { App, HostTemplate } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Button, Card, Disclosure, Row, SearchField, Section, Sheet, TextField } from '../../ui'
import { act, useRead } from '../service'
import { fileNameFor, readySystems } from './images'
import { useHosts, type MachineActions } from './machines'
import styles from './proxmox.module.css'

export type ImageKind = 'disk' | 'disc' | 'template'
const contents = { disk: 'import', disc: 'iso', template: 'vztmpl' } as const
const endings = {
  disk: /\.(qcow2|raw|vmdk|ova)$/,
  disc: /\.(iso|img)$/i,
  template: /\.tar\.(gz|xz|zst|bz2)$/,
}

function Templates({
  app,
  node,
  onFetch,
}: {
  app: App
  node: string
  onFetch: (template: HostTemplate) => void
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const from = useRead<{ templates: HostTemplate[] }>(app, 'templates', { node })
  const words = search.trim().toLowerCase()
  return (
    <>
      <SearchField label={t('machines.searchTemplates')} value={search} onSearch={setSearch} />
      <Loaded from={from}>
        {({ templates }) => {
          // The plain systems first. The others come with a program in them.
          const found = templates
            .filter(({ name, text }) => `${name} ${text}`.toLowerCase().includes(words))
            .sort((one, two) => Number(two.section === 'system') - Number(one.section === 'system'))
          if (found.length === 0) return <p className={styles.nothing}>{t('ui.noMatch')}</p>
          return (
            <Card>
              {found.map((template) => (
                <Row
                  key={template.id}
                  title={`${template.name} ${template.version}`}
                  description={template.text}
                  end={
                    <Button
                      size="small"
                      icon="download"
                      onClick={() => {
                        onFetch(template)
                      }}
                    >
                      {t('machines.fetch')}
                    </Button>
                  }
                />
              ))}
            </Card>
          )
        }}
      </Loaded>
    </>
  )
}

/** Gets something that machines can begin with. The host downloads it by itself. */
export function ImageSheet({
  app,
  node,
  kind,
  actions: { follow },
  onClose,
}: {
  app: App
  node: string
  kind: ImageKind
  actions: MachineActions
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { data } = useHosts(app)
  const [url, setUrl] = useState('')
  const [checksum, setChecksum] = useState('')
  const storage = data?.storages.find(
    (one) => one.node === node && one.available && one.content.includes(contents[kind]),
  )?.name
  const name = fileNameFor(url, kind)
  const isBadAddress = url !== '' && !(/^https?:\/\//.test(url) && endings[kind].test(name))
  const isBadSum = checksum !== '' && !/^(?:[\da-f]{64}|[\da-f]{128})$/i.test(checksum.trim())
  const fetch = (what: string, begin: () => Promise<string | undefined>) => {
    onClose()
    void follow(
      t('machines.failed.fetch', { name: what }),
      t('machines.done.fetch', { name: what }),
      begin,
    )
  }
  const fetchFrom = (from: string, as: string, title: string) => {
    const sum = checksum.trim()
    fetch(title, () =>
      act(app, 'image.fetch', {
        ...{ node, storage, kind, url: from, name: as },
        ...(sum && from === url && { checksum: sum }),
      }),
    )
  }
  const isReady = url !== '' && !isBadAddress && !isBadSum
  const own = (
    <form
      className={styles.fields}
      onSubmit={(event) => {
        event.preventDefault()
        if (isReady) fetchFrom(url, name, name)
      }}
    >
      <TextField
        label={t('machines.address')}
        help={t(`machines.imageAddress.${kind}`)}
        error={isBadAddress ? t(`machines.badImage.${kind}`) : undefined}
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={url}
        onChange={(event) => {
          setUrl(event.target.value.trim())
        }}
      />
      <TextField
        label={t('machines.checksum')}
        help={t('machines.checksumText')}
        error={isBadSum ? t('machines.badChecksum') : undefined}
        code
        autoComplete="off"
        spellCheck={false}
        value={checksum}
        onChange={(event) => {
          setChecksum(event.target.value)
        }}
      />
      <div>
        <Button type="submit" icon="download" disabled={!isReady}>
          {t('machines.fetch')}
        </Button>
      </div>
    </form>
  )
  return (
    <Sheet
      open
      onClose={onClose}
      title={t(`machines.fetchTitle.${kind}`)}
      description={t(storage ? 'machines.fetchText' : 'machines.noImageStorage', { storage, node })}
    >
      {storage && kind === 'disk' && (
        <Card>
          {readySystems.map((one) => (
            <Row
              key={one.name}
              title={one.name}
              end={
                <Button
                  size="small"
                  icon="download"
                  onClick={() => {
                    fetchFrom(one.url, one.file, one.name)
                  }}
                >
                  {t('machines.fetch')}
                </Button>
              }
            />
          ))}
        </Card>
      )}
      {storage && kind === 'template' && (
        <Templates
          app={app}
          node={node}
          onFetch={({ id, name: called }) => {
            fetch(called, () => act(app, 'template.fetch', { node, storage, template: id }))
          }}
        />
      )}
      {storage &&
        (kind === 'disc' ? (
          <Section title={t('machines.fromAddress')}>{own}</Section>
        ) : (
          <Disclosure label={t('machines.fromAddress')}>{own}</Disclosure>
        ))}
    </Sheet>
  )
}
