import type { App, WebFile, WebWish } from '@let-there-be/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../../app/Loaded'
import { Stage } from '../../app/shell'
import { sizeIn, useLocale } from '../../i18n/format'
import { Button, CodeEditor, Dialog, EmptyState, Table, TextField } from '../../ui'
import { useRead } from '../service'
import styles from './nginx.module.css'
import { Review } from './Review'
import { State } from './State'
import { mayChange, pathTo, useWeb } from './web'

const linkTo = (path: string) => `files/${pathTo(path)}`

function NewFile({ app, folder, onClose }: { app: App; folder: string; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [name, setName] = useState('conf.d/')
  const isRight = /^([\w.@+-]+\/)*[\w@+][\w.@+~-]*$/.test(name) && !name.includes('..')
  const go = () => {
    if (!isRight) return
    void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: linkTo(`${folder}/${name}`) } })
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('web.newFile')}
      actions={
        <Button size="footer" look="primary" disabled={!isRight} onClick={go}>
          {t('web.write')}
        </Button>
      }
    >
      <TextField
        label={t('web.fileName')}
        help={t('web.fileNameHelp', { folder })}
        code
        autoComplete="off"
        spellCheck={false}
        value={name}
        onChange={(event) => {
          setName(event.target.value)
        }}
        onKeyDown={({ key }) => {
          if (key === 'Enter') go()
        }}
      />
    </Dialog>
  )
}

/** The folder of NGINX as it is, also what nobody has made here. */
export function FilesPage({ app }: { app: App }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const web = useWeb(app)
  const [adding, setAdding] = useState(false)
  const about = ({ isActive, isSecret, link }: WebFile) =>
    isSecret
      ? t('web.secret')
      : link
        ? t('web.linkTo', { link })
        : t(isActive ? 'web.read' : 'web.unused')
  const short = ({ path }: WebFile) => path.replace(`${web.data?.folder ?? ''}/`, '')
  return (
    <Stage
      title={t('web.files')}
      {...(web.data && { description: web.data.folder })}
      actions={
        mayChange(app) &&
        web.data && (
          <Button
            icon="plus"
            onClick={() => {
              setAdding(true)
            }}
          >
            {t('web.newFile')}
          </Button>
        )
      }
    >
      <Loaded from={web}>
        {(server) => (
          <>
            <State app={app} server={server} />
            <Table<WebFile>
              label={t('web.files')}
              entries={server.files}
              idOf={({ path }) => path}
              nameOf={short}
              sortedBy={{ id: 'path', desc: false }}
              {...(mayChange(app) && {
                link: ({ path }: WebFile) => (
                  <Link to="/a/$app/$" params={{ app: app.id, _splat: linkTo(path) }} />
                ),
              })}
              columns={[
                { ...{ id: 'path', header: t('web.file') }, cell: short, sortBy: short },
                { ...{ id: 'use', header: t('web.use') }, cell: about, sortBy: about },
                {
                  ...{ id: 'size', header: t('web.size'), align: 'end' },
                  cell: ({ size }) => sizeIn(locale, size),
                  sortBy: ({ size }) => size,
                },
              ]}
            />
          </>
        )}
      </Loaded>
      {adding && web.data && (
        <NewFile
          app={app}
          folder={web.data.folder}
          onClose={() => {
            setAdding(false)
          }}
        />
      )}
    </Stage>
  )
}

function Editor({
  app,
  path,
  text,
  digest,
  isBusy,
}: {
  app: App
  path: string
  text: string
  digest: string
  isBusy: boolean
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [draft, setDraft] = useState(text)
  const [wish, setWish] = useState<WebWish>()
  return (
    <>
      <CodeEditor label={path} language="nginx" value={draft} onChange={setDraft} height={480} />
      <div className={styles.save}>
        {digest !== '' && (
          <Button
            icon="trash"
            disabled={isBusy}
            onClick={() => {
              setWish({ remove: path })
            }}
          >
            {t('web.deleteFile')}
          </Button>
        )}
        <Button
          look="primary"
          disabled={isBusy || draft === text}
          onClick={() => {
            setWish({ files: [{ path, digest, text: draft, link: '' }] })
          }}
        >
          {t('web.look')}
        </Button>
      </div>
      {wish && (
        <Review
          app={app}
          wish={wish}
          onClose={() => {
            setWish(undefined)
          }}
          onDone={() => {
            if ('remove' in wish)
              void navigate({ to: '/a/$app/$', params: { app: app.id, _splat: 'files' } })
          }}
        />
      )}
    </>
  )
}

export function FilePage({ app, path }: { app: App; path: string }) {
  const { t } = useTranslation()
  const web = useWeb(app)
  const known = web.data?.files.find((one) => one.path === path)
  return (
    <Stage title={path.slice(path.lastIndexOf('/') + 1)} description={path}>
      <Loaded from={web}>
        {(server) => (
          <>
            <State app={app} server={server} />
            {!known ? (
              <Editor
                {...{ app, path }}
                {...{ text: '', digest: '', isBusy: server.waiting !== null }}
              />
            ) : known.link ? (
              <EmptyState title={t('web.isLink')} text={t('web.linkTo', { link: known.link })} />
            ) : known.isReadable ? (
              // It is read again once somebody has changed it, here or there.
              <Text key={known.digest} app={app} path={path} isBusy={server.waiting !== null} />
            ) : (
              <EmptyState
                title={t(known.isSecret ? 'web.secret' : 'web.notText')}
                text={t(known.isSecret ? 'web.secretText' : 'web.notTextText')}
              />
            )}
          </>
        )}
      </Loaded>
    </Stage>
  )
}

function Text({ app, path, isBusy }: { app: App; path: string; isBusy: boolean }) {
  const from = useRead<{ text: string | null; digest: string }>(app, 'file', { path })
  return (
    <Loaded from={from}>
      {({ text, digest }) => (
        <Editor key={digest} {...{ app, path, digest, isBusy }} text={text ?? ''} />
      )}
    </Loaded>
  )
}
