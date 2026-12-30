import { useTranslation } from 'react-i18next'
import { Cancelled, refusal } from '../server/api'
import { toast } from '../ui'

/** Details that say more than their code. Others only help whoever reads the log. */
const known = [
  'last_owner',
  'last_way_in',
  'only_way_in',
  'last_factor',
  'no_password',
  'in_use',
  'name',
  'network',
  'second_factor',
  'viewing_as',
  'unknown_person',
  'issuer',
  'locked_out',
  'public_range',
  'checks',
  'typed',
  'address_taken',
  'own_address',
  'insecure',
  'unconfirmed',
  'damaged',
  'key',
  'space',
  'no_model',
  'restarted',
  'writing',
  'answers',
  'no_tools',
  'no_vision',
  'no_account',
  'no_cloud',
  'no_helper',
  'no_machine',
  'running',
  'stopped',
  'console',
  'device',
  'card',
  'card_taken',
  'own_machine',
  'protected',
  'no_backup',
  'no_backup_storage',
  'other_kind',
  'unused',
  'busy',
  'ours',
  'file_exists',
  'nobody_there',
  'no_image_storage',
  'address_used',
  'address_clash',
  'own_way',
  'change_waiting',
  'file_changed',
  'vpn_full',
  'no_network',
  'no_site_folder',
  'site_there',
  'no_streams',
  'port_of_sites',
  'no_endpoint',
  'no_agent',
  'no_way',
  'certificate_running',
  'certificate_there',
  'certificate_used',
  'certificate_failed',
  'certificate_key',
  'certificate_chain',
  'certificate_expired',
  'by_hand',
  'agent_address',
  'agent_failed',
  'no_outside',
  'install_failed',
] as const

/** Turns what went wrong into a sentence, and says it. */
export function useProblems() {
  const { t } = useTranslation()
  /** `own` replaces the general sentence where the page knows what was typed. */
  const say = (error: unknown, own: { wrong?: string; invalid?: string } = {}): string => {
    const problem = refusal(error)
    if (!problem) return t('problems.internal')
    const { code, detail, permission, retryAfterMs } = problem
    const special = known.find((one) => one === detail)
    if (special) return t(`problems.detail.${special}`)
    if (code === 'too_many') {
      return t('problems.too_many', { count: Math.ceil((retryAfterMs ?? 60_000) / 60_000) })
    }
    // Not the person lacks it but the key that this app has over there.
    if (code === 'forbidden' && permission) {
      return t('problems.forbiddenThere', { right: permission })
    }
    if (code === 'refused' && detail) return t('problems.refusedWith', { words: detail })
    if ((code === 'wrong' || code === 'invalid') && own[code]) return own[code]
    return t(`problems.${code}`)
  }
  return {
    say,
    /** Runs something. A toast says what failed. Gives back whether it worked. */
    attempt: async (what: string, run: () => Promise<unknown>): Promise<boolean> => {
      try {
        await run()
        return true
      } catch (error) {
        if (!(error instanceof Cancelled)) toast.failed(what, say(error))
        return false
      }
    },
  }
}
