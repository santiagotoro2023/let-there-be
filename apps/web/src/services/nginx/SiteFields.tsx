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
import styles from './nginx.module.css'
import { mistakesIn, type SiteDraft } from './siteDraft'

/** Everything about a site. What few people need is behind "All options". */
export function SiteFields({
  draft,
  onChange,
}: {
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
          onChange({ names: event.target.value })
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
      <Disclosure label={t('web.all')}>
        <div className={styles.fields}>
          <TextField
            label={t('web.chain')}
            help={t('web.chainHelp')}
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
