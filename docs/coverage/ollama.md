# What of Ollama works here

Version 0.40.26. The names come from Ollama's own source (`node scripts/coverage/ollama.mjs <version>` writes `ollama.json`), and `scripts/check-coverage.mjs` fails when one of them has no line here. The states are explained in `docs/CONNECTORS.md`, "Coverage". Nothing is `done` before it was tried against a real Ollama.

## Calls

| Name | What it does | Place here | State |
|---|---|---|---|
| `GET /` | Says that it runs | `GET /api/version`, which also says which one | same |
| `GET /api/version` | Its version | Connection test, app settings | done |
| `GET /api/status` | Whether its cloud functions are off, and by what | Settings, Cloud | done |
| `GET /api/tags` | Installed models | Models | done |
| `GET /api/ps` | Loaded models, their memory, until when | Models, Home | done |
| `POST /api/show` | Everything about one model | Model page | done |
| `POST /api/pull` | Download a model | Models, "Download model" | done |
| `POST /api/push` | Publish a model on ollama.com | Model page, "Publish" | next |
| `POST /api/create` | Make a model from another one | Model page, "Save as new model" | done |
| `POST /api/create` with `files` | Make a model from files | Download sheet, "From a file" | next |
| `POST /api/blobs/:digest` | Hand over a model file | Models, "From a file" | next |
| `POST /api/copy` | Copy or rename a model | Model page | done |
| `DELETE /api/delete` | Delete a model | Models, model page | done |
| `POST /api/chat` | A conversation, with tools, pictures and thinking | Chat, helper | done |
| `POST /api/generate` | Text without a conversation; loads and unloads a model | Model page, "Try it", "Load", "Unload" | done |
| `POST /api/embed` | Turns text into numbers for searching | Model page, "Try it" of such models | done |
| `POST /api/embeddings` | The older form of `/api/embed` | `POST /api/embed` | same |
| `GET /api/experimental/model-recommendations` | Models that Ollama suggests | "Download model" | done |
| `POST /api/experimental/web_search` | Searches the web through ollama.com | Chat, "Search the web" (built, waits for an account to be tried with) | next |
| `POST /api/experimental/web_fetch` | Reads a web page through ollama.com | Chat, "Search the web" (built, waits for an account to be tried with) | next |
| `POST /api/me` | Who is signed in at ollama.com | Settings, Cloud (built, waits for an account to be tried with) | next |
| `POST /api/signout` | Signs out there | Settings, Cloud (built, waits for an account to be tried with) | next |
| `DELETE /api/user/keys/:encodedKey` | The older form of signing out | `POST /api/signout` | same |
| `GET /api/balance` | What is left in that account | Settings, Cloud (built, waits for an account to be tried with) | next |
| `GET /api/usage` | What was used of it | Settings, Cloud (built, waits for an account to be tried with) | next |
| `POST /v1/audio/transcriptions` | Speech to text | Model page, "Try it"; dictating in the chat | next |
| `POST /v1/audio/translations` | Speech to English text | Model page, "Try it" | next |
| `POST /v1/audio/speech` | Text to speech | Model page, "Try it"; "Read aloud" in the chat | next |
| `POST /v1/systemone` | Typed answers of a decision model | Model page, "Try it" of such models | next |
| `GET /v1/models` | The list for programs that speak OpenAI's way | `GET /api/tags` | same |
| `GET /v1/models/:model` | One model of it | `POST /api/show` | same |
| `POST /v1/chat/completions` | A conversation, OpenAI's way | `POST /api/chat` | same |
| `POST /v1/completions` | Text, OpenAI's way | `POST /api/generate` | same |
| `POST /v1/embeddings` | Numbers, OpenAI's way | `POST /api/embed` | same |
| `POST /v1/responses` | A conversation, OpenAI's newer way | `POST /api/chat` | same |
| `POST /v1/responses/compact` | Shortens such a conversation | `POST /api/chat` | same |
| `POST /v1/messages` | A conversation, Anthropic's way | `POST /api/chat` | same |

## Parameters of a model

Each can be set for one chat, and saved in a model of one's own. Common ones first, the rest under "Advanced".

| Name | What it does | Place here | State |
|---|---|---|---|
| `temperature` | How freely it answers | Common | done |
| `num_ctx` | How much it keeps in mind | Common | done |
| `num_predict` | How long an answer may get | Common | done |
| `stop` | Words at which it stops | Common | done |
| `seed` | The same question gives the same answer | Common | done |
| `top_k` | From how many words it chooses | Advanced | done |
| `top_p` | From how likely words it chooses | Advanced | done |
| `min_p` | How likely a word must be at least | Advanced | done |
| `repeat_penalty` | How strongly it avoids repeating itself | Advanced | done |
| `repeat_last_n` | How far back it looks for that | Advanced | done |
| `presence_penalty` | Avoids words that were there already | Advanced | done |
| `frequency_penalty` | Avoids words that were there often | Advanced | done |
| `num_keep` | What stays when the memory is full | Advanced | done |
| `num_gpu` | How many layers lie on the graphics card | Advanced | done |
| `main_gpu` | Which card does the main work | Advanced | done |
| `num_thread` | How many processor threads it uses | Advanced | done |
| `num_batch` | How much it reads at once | Advanced | done |
| `use_mmap` | Reads the model from the disk as needed | Advanced | done |
| `draft_num_predict` | How far a draft model runs ahead | Advanced | done |
| `typical_p` | An older way to choose words | Ollama refuses it in a model and only warns in a request (`api/types.go`) | impossible |

## What a chat can be told

| Name | What it does | Place here | State |
|---|---|---|---|
| `model` | Which model answers | Chat, choice at the bottom | done |
| `messages` | The conversation, with pictures | Chat | done |
| `options` | The parameters above | Chat, "Settings of this chat" | done |
| `think` | Whether and how much it thinks first | Chat, "Thinking" | done |
| `keep_alive` | How long the model stays loaded | Chat and model page | done |
| `format` | Answer as JSON, also after a given form | Chat, "Settings of this chat", Advanced | done |
| `tools` | What it may use | Helper | done |
| `truncate` | Cuts old messages when it gets too long | Chat, Advanced | done |
| `shift` | Moves on when the memory is full | Chat, Advanced | done |
| `runner` | Which build of a model is used | Model page, when there are several | next |
| `logprobs` | How sure it was of each word | Model page, "Try it" | done |
| `top_logprobs` | Which words it nearly took | Model page, "Try it" | done |
| `stream` | Word by word or all at once | Always word by word; `messages` | same |
| `_debug_render_only` | Shows the text the model really gets | Model page, "Try it" | done |

## What a new model can be told

| Name | What it does | Place here | State |
|---|---|---|---|
| `model` | Its name | "Save as new model" | done |
| `from` | On which one it is based | "Save as new model" | done |
| `system` | What it always knows about its task | Model page | done |
| `template` | How the conversation is written for it | Model page, Advanced | done |
| `parameters` | The parameters above | Model page | done |
| `messages` | Example conversation | Model page | done |
| `license` | Its licence | Model page | done |
| `quantize` | Makes it smaller and less exact | "From a file" | next |
| `files` | The files it is made of | "From a file" | next |
| `adapters` | Additions trained for it | "From a file" | next |
| `draft_files` | A small model that runs ahead | "From a file", Advanced | next |
| `draft_quantize` | Makes that one smaller | "From a file", Advanced | next |
| `renderer` | A built-in way to write the conversation | Model page, Advanced | done |
| `parser` | A built-in way to read its answer | Model page, Advanced | done |
| `requires` | The oldest Ollama that can run it | Model page, Advanced | done |
| `capabilities` | What it can do besides | Model page, Advanced | next |
| `info` | Details about its build | Model page, Advanced | next |
| `list` | Several builds under one name | Model page, Advanced | next |
| `remote_host` | Runs it on another Ollama | "Save as new model", Advanced | next |
| `stream` | Whether progress is told | Always on, so that progress can be shown | same |
| `name` | The older form of `model` | `model` | same |
| `quantization` | The older form of `quantize` | `quantize` | same |

## Settings of the server

Ollama reads them from its environment when it starts and offers no call to see or change them. Settings, Server shows all of them with that reason, what each does and what Ollama does without it. They become switches once Let There Be has its agent beside Ollama (phase 4) or has installed it (phase 5).

| Name | What it does | Place here | State |
|---|---|---|---|
| `OLLAMA_HOST` | Address and port it answers on | Server, Network | missing |
| `OLLAMA_ORIGINS` | Web pages that may use it directly | Server, Network | missing |
| `OLLAMA_AUTH` | Signs requests to other Ollama servers | Server, Network | missing |
| `OLLAMA_REMOTES` | Servers that models may run on | Server, Network | missing |
| `HTTP_PROXY` | Proxy for plain connections | Server, Network | missing |
| `HTTPS_PROXY` | Proxy for encrypted connections | Server, Network | missing |
| `NO_PROXY` | Addresses without a proxy | Server, Network | missing |
| `OLLAMA_NO_CLOUD` | Switches off everything that needs ollama.com | Server, Network | missing |
| `OLLAMA_MODELS` | Folder of the models | Server, Models | missing |
| `OLLAMA_KEEP_ALIVE` | How long a model stays loaded | Server, Models | missing |
| `OLLAMA_CONTEXT_LENGTH` | How much models keep in mind | Server, Models | missing |
| `OLLAMA_MAX_LOADED_MODELS` | How many are loaded at once | Server, Models | missing |
| `OLLAMA_NUM_PARALLEL` | How many requests at once | Server, Models | missing |
| `OLLAMA_MAX_QUEUE` | How many requests may wait | Server, Models | missing |
| `OLLAMA_LOAD_TIMEOUT` | When it gives up loading | Server, Models | missing |
| `OLLAMA_NOPRUNE` | Keeps files that no model uses | Server, Models | missing |
| `OLLAMA_MAX_TRANSFER_STREAMS` | Parallel downloads | Server, Models | missing |
| `OLLAMA_CREATE_REMOTE` | Makes models through the API even on the same machine | Server, Advanced | missing |
| `OLLAMA_FLASH_ATTENTION` | Saves memory with long texts | Server, Memory and graphics card | missing |
| `OLLAMA_KV_CACHE_TYPE` | How exactly it stores the conversation | Server, Memory and graphics card | missing |
| `OLLAMA_KV_CACHE_DIR` | Folder of stored conversations | Server, Memory and graphics card | missing |
| `OLLAMA_KV_CACHE_DISK_SIZE` | How much disk they may take | Server, Memory and graphics card | missing |
| `OLLAMA_KV_CACHE_DISK_TTL` | How long they stay | Server, Memory and graphics card | missing |
| `OLLAMA_KV_CACHE_POLICY` | How much stays ready while idle | Server, Memory and graphics card | missing |
| `OLLAMA_GPU_OVERHEAD` | Graphics memory it leaves free | Server, Memory and graphics card | missing |
| `OLLAMA_SCHED_SPREAD` | Spreads a model over all cards | Server, Memory and graphics card | missing |
| `OLLAMA_IGPU_ENABLE` | Uses built-in graphics | Server, Memory and graphics card | missing |
| `OLLAMA_VULKAN` | Uses cards through Vulkan | Server, Memory and graphics card | missing |
| `OLLAMA_LLM_LIBRARY` | Which library calculates | Server, Memory and graphics card | missing |
| `LLAMA_ARG_FIT` | Fits memory settings by itself | Server, Memory and graphics card | missing |
| `LLAMA_ARG_FIT_TARGET` | Graphics memory that it leaves free while doing so | Server, Memory and graphics card | missing |
| `CUDA_VISIBLE_DEVICES` | Which NVIDIA cards it sees | Server, Memory and graphics card | missing |
| `HIP_VISIBLE_DEVICES` | Which AMD cards, by number | Server, Memory and graphics card | missing |
| `ROCR_VISIBLE_DEVICES` | Which AMD cards, by name or number | Server, Memory and graphics card | missing |
| `GGML_VK_VISIBLE_DEVICES` | Which Vulkan cards | Server, Memory and graphics card | missing |
| `GPU_DEVICE_ORDINAL` | Which AMD cards, an older way | Server, Memory and graphics card | missing |
| `HSA_OVERRIDE_GFX_VERSION` | Treats an AMD card like another one | Server, Memory and graphics card | missing |
| `OLLAMA_DEBUG` | Writes more into the log | Server, Advanced | missing |
| `OLLAMA_DEBUG_LOG_REQUESTS` | Keeps every question in a file | Server, Advanced | missing |
| `OLLAMA_GO_TEMPLATE` | Uses the template of a model | Server, Advanced | missing |
| `OLLAMA_NOHISTORY` | No history in its command line | Only for its own command line, which nobody uses here | impossible |
| `OLLAMA_EDITOR` | Editor of its command line | Only for its own command line, which nobody uses here | impossible |
