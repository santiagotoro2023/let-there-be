import { useTranslation } from 'react-i18next'
import { accentOf, setPreferences, usePreferences } from '../../app/preferences'
import { useToday } from '../../app/useToday'
import { accents, customAccent } from '../../art/accent'
import { pictureIds, pictureOf } from '../../art/pictures'
import { Thumbnail } from '../../art/Thumbnail'
import { ChoiceTiles, PictureStrip, Swatches, type Option } from '../../ui'
import { lookNames, lookOf, looks, type LookName } from './looks'
import styles from './settings.module.css'

/** A small picture of the window: rail, stage and a button in the accent. */
function LookPreview({ name }: { name: LookName }) {
  const { accent, background } = looks[name]
  const { fill } = accents[accent]
  return (
    <span className={styles.look}>
      {background !== 'none' && <Thumbnail id={background} accent={fill} />}
      <span className={styles.window} />
      <span className={styles.button} style={{ backgroundColor: fill }} />
    </span>
  )
}

/** Three complete looks. Also step 4 of the wizard. */
export function LookPresets() {
  const { t } = useTranslation()
  const now = usePreferences()
  return (
    <ChoiceTiles<LookName | ''>
      label={t('appearance.looks')}
      value={lookOf(now) ?? ''}
      onChange={(name) => {
        if (name) setPreferences(looks[name])
      }}
      options={lookNames.map((name) => ({
        value: name,
        label: t(`appearance.look.${name}`),
        preview: <LookPreview name={name} />,
      }))}
      large
    />
  )
}

export function AccentChoice() {
  const { t } = useTranslation()
  const { accent } = usePreferences()
  return (
    <Swatches
      label={t('appearance.accent')}
      value={accent}
      onChange={(value) => {
        setPreferences({ accent: value as typeof accent })
      }}
      options={Object.entries(accents).map(([value, { fill }]) => ({
        value,
        label: t(`appearance.accents.${value as keyof typeof accents}`),
        color: fill,
      }))}
      own={{ label: t('appearance.ownAccent') }}
    />
  )
}

/** True if the chosen colour had to be made lighter or darker. */
export const isCorrected = (accent: string): boolean =>
  !(accent in accents) && customAccent(accent).corrected

export function BackgroundChoice() {
  const { t } = useTranslation()
  const { accent, background } = usePreferences()
  const { fill } = accentOf(accent)
  const today = pictureOf('daily', useToday())
  return (
    <PictureStrip
      label={t('appearance.background')}
      value={background}
      onChange={(value) => {
        setPreferences({ background: value })
      }}
      options={[
        { value: 'none', label: t('appearance.noPicture') },
        {
          value: 'daily',
          label: t('appearance.daily'),
          ...(today && { picture: <Thumbnail id={today} accent={fill} /> }),
        },
        ...pictureIds.map((id) => ({
          value: id,
          label: t(`appearance.pictures.${id}`),
          picture: <Thumbnail id={id} accent={fill} />,
        })),
      ]}
      backLabel={t('ui.earlier')}
      onwardLabel={t('ui.later')}
    />
  )
}

/** Lines at the real distance of each density. */
export function densityOptions<Value extends string>(
  options: readonly Option<Value>[],
): (Option<Value> & { preview: React.ReactNode })[] {
  return options.map((option) => ({
    ...option,
    preview: (
      <span className={styles.lines} data-lines={option.value}>
        <span />
        <span />
        <span />
        <span />
        <span />
        <span />
      </span>
    ),
  }))
}
