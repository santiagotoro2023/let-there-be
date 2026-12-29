import { useTranslation } from 'react-i18next'
import {
  accentOf,
  setPreferences,
  usePreferences,
  usePreferenceState,
  type Preferences,
  type SavedLook,
} from '../../app/preferences'
import { useProblems } from '../../app/problems'
import { UploadButton } from '../../app/UploadButton'
import { useToday } from '../../app/useToday'
import { accents, customAccent } from '../../art/accent'
import { isOwnPicture, pictureIds, pictureOf, type OwnPicture } from '../../art/pictures'
import { call } from '../../server/api'
import { askAgain, useServer } from '../../server/queries'
import { Thumbnail } from '../../art/Thumbnail'
import { Button, ChoiceTiles, PictureStrip, Swatches, type Option } from '../../ui'
import { isSameLook, lookNames, lookOf, looks, wholeLook, type LookName } from './looks'
import styles from './settings.module.css'

/** A small picture of the window: rail, stage and a button in the accent. */
function LookPreview({ accent, background }: Pick<Preferences, 'accent' | 'background'>) {
  const { fill } = accentOf(accent)
  const picture = pictureOf(background)
  return (
    <span className={styles.look}>
      {picture && <Thumbnail id={picture} accent={fill} />}
      <span className={styles.window} />
      <span className={styles.button} style={{ backgroundColor: fill }} />
    </span>
  )
}

/** Those of this person, and those that an admin offers to everyone. */
export function useSavedLooks() {
  const { base, ownLooks: own } = usePreferenceState()
  const offered = base.looks
  return { own, offered, all: [...offered, ...own.filter(({ id }) => !has(offered, id))] }
}
export const has = (looks: readonly SavedLook[], id: string): boolean =>
  looks.some((one) => one.id === id)

/** Complete looks: three of ours, then the saved ones. Also step 4 of the wizard. */
export function LookPresets() {
  const { t } = useTranslation()
  const now = usePreferences()
  const { all } = useSavedLooks()
  const saved = all.find(({ look }) => isSameLook(look, now))
  return (
    <ChoiceTiles
      label={t('appearance.looks')}
      value={saved?.id ?? lookOf(now) ?? ''}
      onChange={(id) => {
        const chosen = all.find((one) => one.id === id)
        if (chosen) setPreferences(wholeLook(chosen.look))
        else if (id in looks) setPreferences(looks[id as LookName])
      }}
      options={[
        ...lookNames.map((name) => ({
          value: name,
          label: t(`appearance.look.${name}`),
          preview: <LookPreview {...looks[name]} />,
        })),
        ...all.map(({ id, name, look }) => ({
          value: id,
          label: name,
          preview: <LookPreview {...wholeLook(look)} />,
        })),
      ]}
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
      own={{ label: t('appearance.ownAccent'), code: t('appearance.ownAccentCode') }}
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
  const own = useServer<{ uploads: string[] }>(uploadsPath).data?.uploads ?? []
  // One that comes with the defaults is not among one's own.
  const mine = own.map((id): OwnPicture => `upload:${id}`)
  const uploaded =
    isOwnPicture(background) && !mine.includes(background) ? [background, ...mine] : mine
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
          ...(today && { named: true, picture: <Thumbnail id={today} accent={fill} /> }),
        },
        ...uploaded.map((id, index) => ({
          value: id,
          label: t('appearance.ownPictureOf', { number: index + 1 }),
          picture: <Thumbnail id={id} accent={fill} />,
        })),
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

const uploadsPath = '/me/uploads?kind=background'

/** Brings a picture along, and takes it away again. */
export function OwnBackground() {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const { background } = usePreferences()
  const own = useServer<{ uploads: string[] }>(uploadsPath).data?.uploads ?? []
  const id = own.find((one) => background === `upload:${one}`)
  return (
    <>
      {id && (
        <Button
          size="small"
          onClick={() =>
            void attempt(t('appearance.pictureNotRemoved'), async () => {
              await call('DELETE', `/me/uploads/${id}`)
              setPreferences({ background: null })
              await askAgain('/me/uploads')
            })
          }
        >
          {t('appearance.removePicture')}
        </Button>
      )}
      <UploadButton
        kind="background"
        onUploaded={(name) => {
          setPreferences({ background: name })
          void askAgain('/me/uploads')
        }}
      />
    </>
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
