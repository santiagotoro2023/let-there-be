export interface Limits {
  min: number
  max: number
  step: number
  /** What counts if nobody says anything, from Ollama's source. Without one it decides itself. */
  default?: number
  /** Belongs to what most people want to change. */
  isCommon?: true
}

/**
 * The parameters of a model that are numbers. Without schemas, so that the browser can use it for
 * its fields. `docs/coverage/ollama.md` lists all parameters.
 */
export const tuning = {
  temperature: { min: 0, max: 5, step: 0.1, default: 0.8, isCommon: true },
  num_ctx: { min: 1, max: 10_000_000, step: 1024, isCommon: true },
  num_predict: { min: -2, max: 10_000_000, step: 128, default: -1, isCommon: true },
  seed: { min: -1, max: 2_147_483_647, step: 1, default: -1, isCommon: true },
  top_k: { min: 0, max: 100_000, step: 5, default: 40 },
  top_p: { min: 0, max: 1, step: 0.05, default: 0.9 },
  min_p: { min: 0, max: 1, step: 0.05, default: 0 },
  repeat_penalty: { min: 0, max: 10, step: 0.1, default: 1 },
  repeat_last_n: { min: -1, max: 10_000_000, step: 16, default: 64 },
  presence_penalty: { min: -2, max: 2, step: 0.1, default: 0 },
  frequency_penalty: { min: -2, max: 2, step: 0.1, default: 0 },
  num_keep: { min: -1, max: 10_000_000, step: 1, default: 4 },
  num_gpu: { min: -1, max: 10_000, step: 1, default: -1 },
  main_gpu: { min: 0, max: 1000, step: 1, default: 0 },
  num_thread: { min: 0, max: 10_000, step: 1, default: 0 },
  num_batch: { min: 1, max: 1_000_000, step: 64, default: 512 },
  draft_num_predict: { min: 0, max: 10_000, step: 1, default: 4 },
} as const satisfies Record<string, Limits>
export type Tuning = keyof typeof tuning
