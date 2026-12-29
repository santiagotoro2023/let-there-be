import i18next from 'i18next'
import { call } from '../server/api'
import { toast } from '../ui'
import { connectPreferences, takePerson } from './preferences'
import { getSession, onSession } from './session'

/** Ties the settings of the person who is signed in to the server. */
export function keepPreferences(): void {
  connectPreferences({
    save: (change) => call('PATCH', '/me/preferences', change),
    failed: () => {
      toast.failed(i18next.t('appearance.notKept'), i18next.t('appearance.notKeptText'))
    },
  })
  const take = () => {
    const now = getSession()
    takePerson(now?.state === 'signed_in' ? now.me : undefined)
  }
  onSession(take)
  take()
}
