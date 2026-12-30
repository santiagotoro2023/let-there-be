/**
 * What the server of Ollama reads from its environment when it starts, in the order of the page.
 * `docs/coverage/ollama.md` has the same names, and a test compares them. What stands beside a name
 * is what Ollama does without it, from its own source (`envconfig/config.go`).
 */
type Standard = 'on' | 'off' | 'nothing' | 'all' | 'byItself' | { is: string }
const own = <const Name extends string>(name: Name, standard: Standard) => ({ name, standard })
const is = (value: string): Standard => ({ is: value })

export const serverSettings = {
  network: [
    own('OLLAMA_HOST', is('127.0.0.1:11434')),
    own('OLLAMA_ORIGINS', is('localhost')),
    own('OLLAMA_NO_CLOUD', 'off'),
    own('OLLAMA_REMOTES', is('ollama.com')),
    own('OLLAMA_AUTH', 'off'),
    own('HTTPS_PROXY', 'nothing'),
    own('HTTP_PROXY', 'nothing'),
    own('NO_PROXY', 'nothing'),
  ],
  models: [
    own('OLLAMA_MODELS', is('~/.ollama/models')),
    own('OLLAMA_KEEP_ALIVE', is('5m')),
    own('OLLAMA_CONTEXT_LENGTH', 'byItself'),
    own('OLLAMA_MAX_LOADED_MODELS', 'byItself'),
    own('OLLAMA_NUM_PARALLEL', 'byItself'),
    own('OLLAMA_MAX_QUEUE', is('512')),
    own('OLLAMA_LOAD_TIMEOUT', is('5m')),
    own('OLLAMA_MAX_TRANSFER_STREAMS', is('4')),
    own('OLLAMA_NOPRUNE', 'off'),
  ],
  graphics: [
    own('CUDA_VISIBLE_DEVICES', 'all'),
    own('ROCR_VISIBLE_DEVICES', 'all'),
    own('HIP_VISIBLE_DEVICES', 'all'),
    own('GPU_DEVICE_ORDINAL', 'all'),
    own('GGML_VK_VISIBLE_DEVICES', 'all'),
    own('OLLAMA_VULKAN', 'on'),
    own('OLLAMA_IGPU_ENABLE', 'byItself'),
    own('OLLAMA_SCHED_SPREAD', 'off'),
    own('OLLAMA_GPU_OVERHEAD', is('0')),
    own('HSA_OVERRIDE_GFX_VERSION', 'nothing'),
    own('OLLAMA_LLM_LIBRARY', 'byItself'),
  ],
  memory: [
    own('OLLAMA_FLASH_ATTENTION', 'off'),
    own('OLLAMA_KV_CACHE_TYPE', is('f16')),
    own('OLLAMA_KV_CACHE_POLICY', is('balanced')),
    own('OLLAMA_KV_CACHE_DIR', 'byItself'),
    own('OLLAMA_KV_CACHE_DISK_SIZE', is('10%')),
    own('OLLAMA_KV_CACHE_DISK_TTL', is('24h')),
    own('LLAMA_ARG_FIT', 'on'),
    own('LLAMA_ARG_FIT_TARGET', 'byItself'),
  ],
  advanced: [
    own('OLLAMA_DEBUG', 'off'),
    own('OLLAMA_DEBUG_LOG_REQUESTS', 'off'),
    own('OLLAMA_GO_TEMPLATE', 'on'),
    own('OLLAMA_CREATE_REMOTE', 'off'),
  ],
} as const
export type ServerGroup = keyof typeof serverSettings
