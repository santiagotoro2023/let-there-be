import { useTranslation } from 'react-i18next'
import {
  clocks,
  cornerStyles,
  defaults,
  densities,
  setPreferences,
  strengths,
  textSizes,
  usePreferences,
  type Preferences,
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
} from './LookChoices'
import { lookKeys } from './looks'

const languageNames = { en: 'English', de: 'Deutsch' }

export function AppearancePage() {
  const { t } = useTranslation()
  const now = usePreferences()
  const isChanged = lookKeys.some((key) => now[key] !== defaults[key])

  /** What a row needs to say that its setting was changed, and to take that back. */
  const changed = (key: keyof Preferences & keyof typeof names) =>
    now[key] === defaults[key]
      ? undefined
      : {
          label: t('appearance.reset', { name: names[key] }),
          onReset: () => {
            setPreferences({ [key]: defaults[key] })
          },
        }

  const names = {
    language: t('appearance.language'),
    accent: t('appearance.accent'),
    density: t('appearance.density'),
    textSize: t('appearance.textSize'),
    railNames: t('appearance.railNames'),
    clock: t('appearance.clock'),
    strength: t('appearance.strength'),
    corners: t('appearance.corners'),
    grain: t('appearance.grain'),
    motion: t('appearance.motion'),
    wide: t('appearance.wide'),
  }

  const onOff = (key: 'railNames' | 'grain' | 'motion' | 'wide') => (
    <Row
      title={names[key]}
      description={t(`appearance.${key}Text`)}
      changed={changed(key)}
      end={
        <Switch
          label={names[key]}
          checked={now[key]}
          onChange={(on) => {
            setPreferences({ [key]: on })
          }}
        />
      }
    />
  )

  return (
    <Stage
      width="choices"
      title={t('settings.pages.appearance')}
      description={t('appearance.text')}
      actions={
        <Button
          icon="undo"
          disabled={!isChanged}
          onClick={() => {
            const before = Object.fromEntries(lookKeys.map((key) => [key, now[key]]))
            setPreferences(Object.fromEntries(lookKeys.map((key) => [key, defaults[key]])))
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
      </Section>
      <Section title={t('appearance.colours')}>
        <Card>
          <Row
            title={names.accent}
            description={t('appearance.accentText')}
            changed={changed('accent')}
            end={<AccentChoice />}
          />
        </Card>
        {isCorrected(now.accent) && (
          <Notice title={t('appearance.corrected')} text={t('appearance.correctedText')} />
        )}
      </Section>
      <Section title={t('appearance.background')}>
        <BackgroundChoice />
        <Card>
          <Row
            title={names.strength}
            description={t('appearance.strengthText')}
            changed={changed('strength')}
            end={
              <Segmented
                label={names.strength}
                value={now.strength}
                onChange={(strength) => {
                  setPreferences({ strength })
                }}
                options={strengths.map((value) => ({
                  value,
                  label: t(`appearance.strengths.${value}`),
                }))}
              />
            }
          />
        </Card>
      </Section>
      <Section title={t('appearance.reading')}>
        <Card>
          <Row
            title={names.language}
            description={t('appearance.languageText')}
            changed={changed('language')}
            end={
              <Segmented
                label={names.language}
                value={now.language}
                onChange={(language) => {
                  setPreferences({ language })
                }}
                options={languages.map((value) => ({ value, label: languageNames[value] }))}
              />
            }
          />
          <Row
            title={names.density}
            description={t('appearance.densityText')}
            changed={changed('density')}
            end={
              <ChoiceTiles
                label={names.density}
                value={now.density}
                onChange={(density) => {
                  setPreferences({ density })
                }}
                options={densityOptions(
                  densities.map((value) => ({ value, label: t(`appearance.densities.${value}`) })),
                )}
              />
            }
          />
          <Row
            title={names.textSize}
            description={t('appearance.textSizeText')}
            changed={changed('textSize')}
            end={
              <Segmented
                label={names.textSize}
                value={now.textSize}
                onChange={(textSize) => {
                  setPreferences({ textSize })
                }}
                options={textSizes.map((value) => ({
                  value,
                  label: t(`appearance.textSizes.${value}`),
                }))}
              />
            }
          />
          {onOff('railNames')}
          <Row
            title={names.clock}
            changed={changed('clock')}
            end={
              <Segmented
                label={names.clock}
                value={now.clock}
                onChange={(clock) => {
                  setPreferences({ clock })
                }}
                options={clocks.map((value) => ({ value, label: t(`appearance.clocks.${value}`) }))}
              />
            }
          />
        </Card>
      </Section>
      <Disclosure label={t('ui.advanced')}>
        <Card>
          <Row
            title={names.corners}
            changed={changed('corners')}
            end={
              <Segmented
                label={names.corners}
                value={now.corners}
                onChange={(corners) => {
                  setPreferences({ corners })
                }}
                options={cornerStyles.map((value) => ({
                  value,
                  label: t(`appearance.cornerStyles.${value}`),
                }))}
              />
            }
          />
          {onOff('grain')}
          {onOff('motion')}
          {onOff('wide')}
        </Card>
      </Disclosure>
    </Stage>
  )
}
