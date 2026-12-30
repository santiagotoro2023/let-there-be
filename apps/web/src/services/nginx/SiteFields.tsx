import type { App, WebCertificate } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import {
  Checkbox,
  Disclosure,
  NumberField,
  RadioGroup,
  Select,
  TextArea,
  TextField,
} from '../../ui'
import { partsOf } from '../wireguard/addresses'
import { certificateTitle, fitting, useCertificates } from './certificates'
import styles from './nginx.module.css'
import { mistakesIn, type SiteDraft } from './siteDraft'

/** Everything about a site. What few people need is behind "All options". */
export function SiteFields({
  app,
  draft,
  onChange,
}: {
  app: App
  draft: SiteDraft
  onChange: (change: Partial<SiteDraft>) => void
}) {
  const { t } = useTranslation()
  const wrong = mistakesIn(draft)
  // Only what stands in the home network itself can be behind a site.
  const known = useApps()
    .apps.map(({ name, address }) => ({ label: name, value: new URL(address).origin }))
    .filter(({ value }, at, all) => all.findIndex((one) => one.value === value) === at)
  const other = 'other'
  const certificates = useCertificates(app).data?.certificates ?? []
  const chosen = certificates.find(({ chain }) => chain === draft.chain)
  const [byPath, setByPath] = useState(false)
  // One that the list does not have was written by its paths.
  const isByPath = byPath || (draft.chain !== '' && !chosen)
  const paths = (one: WebCertificate | undefined) => ({
    chain: one?.chain ?? '',
    key: one?.key ?? '',
  })
  return (
    <div className={styles.fields}>
      <TextField
        label={t('web.names')}
        help={t('web.namesHelp')}
        error={wrong.names === undefined ? undefined : t('web.badName', { name: wrong.names })}
        autoComplete="off"
        spellCheck={false}
        value={draft.names}
        onChange={(event) => {
          const names = event.target.value
          const best = fitting(certificates, partsOf(names.toLowerCase()))
          onChange({ names, ...(!draft.picked && paths(best)) })
        }}
      />
      {known.length > 0 && (
        <Select
          label={t('web.app')}
          value={known.some(({ value }) => value === draft.target) ? draft.target : other}
          onChange={(next) => {
            onChange({ target: next === other ? '' : next })
          }}
          options={[{ value: other, label: t('web.otherApp') }, ...known]}
        />
      )}
      <TextField
        label={t('web.target')}
        help={t('web.targetHelp')}
        error={wrong.target === undefined ? undefined : t('web.badTarget')}
        code
        autoComplete="off"
        spellCheck={false}
        value={draft.target}
        onChange={(event) => {
          onChange({ target: event.target.value })
        }}
      />
      <RadioGroup<SiteDraft['access']>
        label={t('web.access')}
        value={draft.access}
        onChange={(access) => {
          onChange({ access })
        }}
        options={[
          { value: 'everyone', label: t('web.everyone'), hint: t('web.everyoneText') },
          { value: 'chosen', label: t('web.chosen'), hint: t('web.chosenText') },
        ]}
      />
      {draft.access === 'chosen' && (
        <TextArea
          label={t('web.allowed')}
          help={t('web.allowedHelp')}
          error={
            wrong.allowed === undefined ? undefined : t('web.badPlace', { place: wrong.allowed })
          }
          code
          rows={3}
          value={draft.allowed}
          onChange={(event) => {
            onChange({ allowed: event.target.value })
          }}
        />
      )}
      <Select
        label={t('web.chain')}
        help={t(draft.chain ? 'web.chainHelp' : 'web.noChainHelp')}
        value={isByPath ? other : draft.chain}
        onChange={(next) => {
          setByPath(next === other)
          const one = certificates.find(({ chain }) => chain === next)
          onChange({ picked: true, ...(next !== other && paths(one)) })
        }}
        options={[
          { value: '', label: t('web.noCertificate') },
          ...certificates.map((one) => ({ value: one.chain, label: certificateTitle(one) })),
          { value: other, label: t('web.otherFiles') },
        ]}
      />
      {isByPath && (
        <>
          <TextField
            label={t('web.chainPath')}
            help={t('web.chainPathHelp')}
            error={wrong.chain === undefined ? undefined : t('web.badPath')}
            code
            autoComplete="off"
            spellCheck={false}
            value={draft.chain}
            onChange={(event) => {
              onChange({ chain: event.target.value })
            }}
          />
          <TextField
            label={t('web.key')}
            error={wrong.key === undefined ? undefined : t('web.badPath')}
            code
            autoComplete="off"
            spellCheck={false}
            value={draft.key}
            onChange={(event) => {
              onChange({ key: event.target.value })
            }}
          />
        </>
      )}
      <Disclosure label={t('web.all')}>
        <div className={styles.fields}>
          <Checkbox
            label={t('web.forced')}
            hint={t('web.forcedText')}
            checked={draft.forced}
            onChange={(forced) => {
              onChange({ forced })
            }}
          />
          <Checkbox
            label={t('web.websocket')}
            hint={t('web.websocketText')}
            checked={draft.websocket}
            onChange={(websocket) => {
              onChange({ websocket })
            }}
          />
          <NumberField
            label={t('web.upload')}
            help={t('web.uploadHelp')}
            unit="MiB"
            min={0}
            max={1_048_576}
            value={draft.upload}
            onChange={(upload) => {
              onChange({ upload })
            }}
          />
          <TextArea
            label={t('web.more')}
            help={t('web.moreHelp')}
            code
            rows={5}
            value={draft.more}
            onChange={(event) => {
              onChange({ more: event.target.value })
            }}
          />
        </div>
      </Disclosure>
    </div>
  )
}
