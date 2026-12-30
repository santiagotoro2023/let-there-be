import type { App, HostField, MachineDetails } from '@let-there-be/shared'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProblems } from '../../app/problems'
import { Button, Sheet, toast } from '../../ui'
import { actConfirmed } from '../service'
import { FieldInput, useFieldTitle } from './FieldInput'
import { shownValue, wrongIn } from './fields'
import styles from './proxmox.module.css'

/** One setting of a machine, whichever it is. `isNew`: it is not there yet. */
export function SettingSheet({
  app,
  machine,
  field,
  name: key,
  onClose,
}: {
  app: App
  machine: MachineDetails
  field: HostField
  /** `net0` for the field `net`. */
  name: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const title = useFieldTitle()
  const setting = machine.settings.find((one) => one.key === key)
  const before = shownValue(key, setting?.pending ?? setting?.value ?? '')
  // What is secret comes as stars, and nobody wants to save those.
  const [value, setValue] = useState(field.secret ? '' : before)
  const [busy, setBusy] = useState(false)
  const wrong = wrongIn(field, value)
  const label = title(field.name, key)
  const isDisk = /^(?:scsi|virtio|sata|ide|mp|efidisk|tpmstate|rootfs)\d*$/.test(key)
  const change = async (next: string) => {
    setBusy(true)
    const input = {
      ...{ id: machine.id, digest: machine.digest },
      ...{ set: next === '' ? {} : { [key]: next }, unset: next === '' ? [key] : [] },
    }
    const worked = await attempt(t('machines.failed.change', { name: label }), () =>
      actConfirmed(app, { action: 'machine.change', object: machine.id }, input),
    )
    setBusy(false)
    if (!worked) return
    toast.done(t('machines.saved', { name: label }))
    onClose()
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={label}
      {...(field.text && { description: field.text })}
      actions={
        <>
          {/* A disk is detached in its own section, where it says what happens to the data. */}
          {setting && !isDisk && !field.needed && (
            <Button size="footer" disabled={busy} onClick={() => void change('')}>
              {t(field.many ? 'machines.takeAway' : 'machines.toStandard')}
            </Button>
          )}
          <Button size="footer" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button
            size="footer"
            look="primary"
            busy={busy}
            disabled={wrong !== undefined || value === '' || value === before}
            onClick={() => void change(value)}
          >
            {t('machines.save')}
          </Button>
        </>
      }
    >
      <form
        className={styles.fields}
        onSubmit={(event) => {
          event.preventDefault()
          if (!wrong && value !== '' && value !== before) void change(value)
        }}
      >
        <FieldInput field={field} label={label} value={value} onChange={setValue} alone />
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
