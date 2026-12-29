import type { PreferenceKey } from '@let-there-be/shared'
import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import {
  cardStyles,
  clocks,
  cornerStyles,
  densities,
  fonts,
  headings,
  setPreferences,
  sizes,
  strengths,
  textSizes,
  usePreferences,
  usePreferenceState,
} from '../../app/preferences'
import { Stage } from '../../app/shell'
import { languages } from '../../i18n'
import {
  Button,
  Card,
  ChoiceTiles,
  Disclosure,
  Notice,
  Row,
  Section,
  Select,
  Segmented,
  Switch,
  toast,
} from '../../ui'
import {
  AccentChoice,
  BackgroundChoice,
  densityOptions,
  isCorrected,
  LookPresets,
  OwnBackground,
} from './LookChoices'
import { lookKeys } from './looks'
import { fontNames, useSettingWords, useStartName } from './settingWords'
import { SavedLooks } from './SavedLooks'
import { TakeAlong } from './TakeAlong'

const languageNames = { en: 'English', de: 'Deutsch' }

export function AppearancePage() {
  const { t } = useTranslation()
  const now = usePreferences()
  const { nameOf, valueOf } = useSettingWords()
  const { isChanged, isLocked } = usePreferenceState()
  const { apps } = useApps()
  const startName = useStartName()
  const someChanged = lookKeys.some(isChanged)

  /** What a row needs to say that its setting was changed, and to take that back. */
  const changed = (key: PreferenceKey) =>
    !isChanged(key)
      ? undefined
      : {
          label: t('appearance.reset', { name: nameOf(key) }),
          onReset: () => {
            setPreferences({ [key]: null })
          },
        }

  /** One setting. What an admin has fixed is shown, with the reason instead of the control. */
  const row = (key: PreferenceKey, text: string | undefined, control: ReactNode) =>
    isLocked(key) ? (
      <Row
        key={key}
        title={nameOf(key)}
        description={t('appearance.locked')}
        value={valueOf(key, now)}
      />
    ) : (
      <Row
        key={key}
        title={nameOf(key)}
        {...(text && { description: text })}
        changed={changed(key)}
        end={control}
      />
    )

  const onOff = (key: 'railNames' | 'grain' | 'motion' | 'wide') =>
    row(
      key,
      t(`appearance.${key}Text`),
      <Switch
        label={nameOf(key)}
        checked={now[key]}
        onChange={(on) => {
          setPreferences({ [key]: on })
        }}
      />,
    )

  return (
    <Stage
      width="choices"
      title={t('settings.pages.appearance')}
      description={t('appearance.text')}
      actions={
        <Button
          icon="undo"
          disabled={!someChanged}
          onClick={() => {
            const before = Object.fromEntries(lookKeys.map((key) => [key, now[key]]))
            setPreferences(Object.fromEntries(lookKeys.map((key) => [key, null])))
            toast.done(t('appearance.isDefault'), {
              undo: () => {
                setPreferences(before)
              },
            })
          }}
        >
          {t('home.standard')}
        </Button>
      }
    >
      <Section title={t('appearance.looks')} description={t('appearance.looksText')}>
        <LookPresets />
        <SavedLooks />
      </Section>
      <Section title={t('appearance.colours')}>
        <Card>{row('accent', t('appearance.accentText'), <AccentChoice />)}</Card>
        {isCorrected(now.accent) && (
          <Notice title={t('appearance.corrected')} text={t('appearance.correctedText')} />
        )}
      </Section>
      <Section title={t('appearance.background')}>
        {!isLocked('background') && <BackgroundChoice />}
        <Card>
          {isLocked('background') ? (
            row('background', undefined, null)
          ) : (
            <Row
              title={t('appearance.ownPicture')}
              description={t('appearance.ownPictureText')}
              end={<OwnBackground />}
            />
          )}
          {row(
            'strength',
            t('appearance.strengthText'),
            <Segmented
              label={nameOf('strength')}
              value={now.strength}
              onChange={(strength) => {
                setPreferences({ strength })
              }}
              options={strengths.map((value) => ({
                value,
                label: t(`appearance.strengths.${value}`),
              }))}
            />,
          )}
        </Card>
      </Section>
      <Section title={t('appearance.reading')}>
        <Card>
          <Row
            title={t('appearance.language')}
            description={t('appearance.languageText')}
            end={
              <Segmented
                label={t('appearance.language')}
                value={now.language}
                onChange={(language) => {
                  setPreferences({ language })
                }}
                options={languages.map((value) => ({ value, label: languageNames[value] }))}
              />
            }
          />
          {row(
            'start',
            t('appearance.startText'),
            <Select
              hideLabel
              label={nameOf('start')}
              value={now.start}
              onChange={(start) => {
                setPreferences({ start })
              }}
              options={['home', 'alerts', 'activity', ...apps.map(({ id }) => `app:${id}`)].map(
                (value) => ({ value, label: startName(value) }),
              )}
            />,
          )}
          {row(
            'density',
            t('appearance.densityText'),
            <ChoiceTiles
              label={nameOf('density')}
              value={now.density}
              onChange={(density) => {
                setPreferences({ density })
              }}
              options={densityOptions(
                densities.map((value) => ({ value, label: t(`appearance.densities.${value}`) })),
              )}
            />,
          )}
          {row(
            'size',
            t('appearance.sizeText'),
            <Segmented
              label={nameOf('size')}
              value={now.size}
              onChange={(size) => {
                setPreferences({ size })
              }}
              options={sizes.map((value) => ({ value, label: `${value}%` }))}
            />,
          )}
          {row(
            'textSize',
            t('appearance.textSizeText'),
            <Segmented
              label={nameOf('textSize')}
              value={now.textSize}
              onChange={(textSize) => {
                setPreferences({ textSize })
              }}
              options={textSizes.map((value) => ({
                value,
                label: t(`appearance.textSizes.${value}`),
              }))}
            />,
          )}
          {onOff('railNames')}
          {row(
            'clock',
            undefined,
            <Segmented
              label={nameOf('clock')}
              value={now.clock}
              onChange={(clock) => {
                setPreferences({ clock })
              }}
              options={clocks.map((value) => ({ value, label: t(`appearance.clocks.${value}`) }))}
            />,
          )}
        </Card>
      </Section>
      <Disclosure label={t('ui.advanced')}>
        <Card>
          {row(
            'corners',
            undefined,
            <Segmented
              label={nameOf('corners')}
              value={now.corners}
              onChange={(corners) => {
                setPreferences({ corners })
              }}
              options={cornerStyles.map((value) => ({
                value,
                label: t(`appearance.cornerStyles.${value}`),
              }))}
            />,
          )}
          {row(
            'cards',
            undefined,
            <Segmented
              label={nameOf('cards')}
              value={now.cards}
              onChange={(cards) => {
                setPreferences({ cards })
              }}
              options={cardStyles.map((value) => ({
                value,
                label: t(`appearance.cardStyles.${value}`),
              }))}
            />,
          )}
          {row(
            'heading',
            t('appearance.headingText'),
            <Select
              hideLabel
              label={nameOf('heading')}
              value={now.heading}
              onChange={(heading) => {
                setPreferences({ heading })
              }}
              options={headings.map((value) => ({ value, label: fontNames[value] }))}
            />,
          )}
          {row(
            'font',
            t('appearance.fontText'),
            <Select
              hideLabel
              label={nameOf('font')}
              value={now.font}
              onChange={(font) => {
                setPreferences({ font })
              }}
              options={fonts.map((value) => ({ value, label: fontNames[value] }))}
            />,
          )}
          {onOff('grain')}
          {onOff('motion')}
          {onOff('wide')}
        </Card>
      </Disclosure>
      <Disclosure label={t('appearance.expert')}>
        <Card>
          <Row
            title={t('settings.pages.words')}
            description={t('words.text')}
            icon="message-text"
            link={<Link to="/settings/$page" params={{ page: 'words' }} />}
          />
        </Card>
      </Disclosure>
      <TakeAlong />
    </Stage>
  )
}
