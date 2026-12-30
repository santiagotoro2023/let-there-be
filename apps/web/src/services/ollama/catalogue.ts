import type { App } from '@let-there-be/shared'

/**
 * Models that we know something about, beyond what Ollama proposes. Sizes, abilities and the version they
 * need were read in the registry of ollama.com on 30.12.2026, what they are good for on the pages of their
 * makers. All of them can use tools, so all of them can be the helper.
 */
interface Known {
  name: string
  /** What is downloaded, in bytes. It needs a bit more than that in memory. */
  size: number
  /** The oldest Ollama that can run it. */
  since?: string
}

export const catalogue = {
  /** Runs on a processor too. */
  small: {
    lfm3: { name: 'lfm3:1.7b', size: 1.1e9, since: '0.40.13' },
    bonsai4: { name: 'bonsai-2:4b', size: 1.58e9, since: '0.40.6' },
    granite3: { name: 'granite4.1:3b', size: 2.1e9 },
    bonsai9: { name: 'bonsai-2:9b', size: 3.18e9, since: '0.40.6' },
    qwenSmall: { name: 'qwen3.5:4b', size: 3.32e9, since: '0.30.0' },
    bolt: { name: 'nemotron-3.5-bolt:e2b', size: 4.09e9, since: '0.40.22' },
  },
  /** With 8 to 12 GB on a graphics card. */
  middle: {
    qwenMiddle: { name: 'qwen3.5:9b', size: 6.55e9, since: '0.30.0' },
    mimo: { name: 'mimo-v2.6:9b', size: 6.55e9, since: '0.40.15' },
    gemma4: { name: 'gemma4:e4b', size: 6.58e9, since: '0.30.9' },
    gemma12: { name: 'gemma4:12b', size: 8.02e9, since: '0.30.9' },
    bonsai27: { name: 'bonsai-2:27b', size: 8.26e9, since: '0.40.6' },
  },
  /** With 16 to 24 GB. */
  large: {
    gptoss: { name: 'gpt-oss:20b', size: 13.79e9, since: '0.30.0' },
    qwenLarge: { name: 'qwen3.8:27b', size: 17.74e9, since: '0.32.12' },
    gemma26: { name: 'gemma4:26b', size: 18.73e9, since: '0.30.9' },
    muse: { name: 'muse-glimmer-1.5:30b', size: 19.23e9, since: '0.40.25' },
    qwenMixture: { name: 'qwen3.6:35b', size: 22.62e9, since: '0.30.0' },
  },
} as const satisfies Record<string, Record<string, Known>>

type Groups = typeof catalogue
export type ModelId = { [Group in keyof Groups]: keyof Groups[Group] }[keyof Groups]
export type KnownModel = Known & { id: ModelId }

const isAtLeast = (version: string, wanted: string): boolean =>
  version.localeCompare(wanted, 'en', { numeric: true }) >= 0

/** From the smallest on, without those that this Ollama is too old for. */
export const knownModels = ({ version }: Pick<App, 'version'>) =>
  (Object.keys(catalogue) as (keyof Groups)[]).map((group) => ({
    group,
    models: Object.entries<Known>(catalogue[group])
      .map(([id, one]) => ({ ...one, id: id as ModelId }))
      .filter(({ since }) => !since || !version || isAtLeast(version, since)),
  }))

/** A few for the beginning. The one that suits the helper best comes first here. */
const first = {
  withCard: ['qwenMiddle', 'bonsai4', 'gemma12', 'gemma26', 'qwenMixture'],
  without: ['bonsai4', 'lfm3', 'bonsai9', 'qwenSmall'],
} as const satisfies Record<string, readonly ModelId[]>

export const firstModels = (app: Pick<App, 'version'>, hasCard: boolean) => {
  const ids: readonly ModelId[] = first[hasCard ? 'withCard' : 'without']
  return knownModels(app)
    .flatMap(({ models }) => models)
    .filter(({ id }) => ids.includes(id))
    .map((one) => ({ ...one, isBest: one.id === ids[0] }))
}
