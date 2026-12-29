import { useTranslation } from 'react-i18next'
import { Button, copyText, Row, toast } from '../../ui'

const known = ['immich', 'jellyfin'] as const
type Known = (typeof known)[number]
const isKnown = (id: string): id is Known => known.some((one) => one === id)

/**
 * How the app gets onto the phone or the TV: what people installed it for. Undefined for apps
 * that need nothing else than a browser.
 */
export function useDevicesHelp(id: string, address: string) {
  const { t } = useTranslation()
  if (!isKnown(id)) return undefined
  const full = `https://${address}`
  return {
    title: t(`apps.devices.${id}.title`),
    row: (
      <Row
        title={full}
        description={t(`apps.devices.${id}.text`)}
        end={
          <Button
            size="small"
            icon="copy"
            onClick={() => {
              copyText(full).then(
                () => {
                  toast.done(t('apps.devices.copied'))
                },
                () => {
                  toast.failed(t('errors.notCopied'), t('errors.notCopiedText'))
                },
              )
            }}
          >
            {t('apps.devices.copy')}
          </Button>
        }
      />
    ),
  }
}
