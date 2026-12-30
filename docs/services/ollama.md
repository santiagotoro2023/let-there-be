# Ollama

The first connector (D72): phase 6, first half, right after the foundation. It begins with an Ollama that already runs. Group Chat and AI. Headline on Home: the loaded model, or "No model loaded".

## Installing

Own VM, because models need much memory. With a GPU on the host: propose to give it to Ollama, at the installation and at any time later (D74, `docs/PROVISIONING.md` section 4, "GPU"). Without one: say honestly that answers will be slow, and suggest a small model that fits the memory. The first model is part of the installation. The size of the test machine decides what can be tested (O2).

How it works (`core/placing.ts`, `deploy/add-agent.sh`, tried on the real Proxmox of the lab): a Debian 13 machine, the installer of Ollama itself in a fixed version and with its checksum, and our agent beside it. With a card the machine gets the larger system image, because the small one drives no cards, and starts once more at the end. The first model is chosen in the guide, and can then be the one that helps here.

**Which models we propose (D83):** `apps/web/src/services/ollama/catalogue.ts`, in three groups by what they need. Only models that can use tools, because the helper needs that. Sizes are those of the manifests at registry.ollama.ai. A model that needs a newer Ollama than the installed one is left out. The guide proposes bonsai-2:4b without a card and qwen3.5:9b with one.

Measured on 30.12.2026 on 4 cores without a card, Ollama 0.40.26, one question (seconds until the answer was complete, words per second counted in tokens):

| Model | Thinking | Seconds | Tokens per second |
|---|---|---|---|
| qwen3.5:4b | its default | none after 77 | |
| qwen3.5:4b | off | 9 | 8.7 |
| bonsai-2:4b | off | 6 | 14.6 |
| bonsai-2:9b | off | 12 | 8.5 |

bonsai-2:4b, bonsai-2:9b and qwen3.5:4b all called the tool `list_apps` as they should. That is one question, not a comparison of how good they are.

**Not tried yet:** a real card of NVIDIA or AMD. The lab only has one that no system can compute with, so handing it over is tried and the driver is not.

## Connection

One that Let There Be has installed, or that got its line pasted, answers only on its own machine. What we ask goes through the agent, with its key: `/v1/ollama/api/...` becomes `/api/...` there. So the missing login of Ollama opens nothing. For other programs that want to use it directly, `OLLAMA_HOST` can be changed on the settings page. The rest of this section is about an Ollama that somebody runs themselves.


- Base address `http://<host>:11434`. The local API has **no login**. Whoever reaches the port can use it. Tell the owner to allow only this app's address in the firewall, and check in the connection test whether it is still open to others as far as this can be seen.
- Check: `GET /api/version`.

## Calls

`GET /api/tags` (installed), `GET /api/ps` (loaded, with memory and expiry), `POST /api/show`, `POST /api/chat`, `POST /api/pull`, `POST /api/copy`, `DELETE /api/delete`.

`/api/chat` and `/api/pull` answer with one JSON object per line. Read them as a stream, and handle lines cut in the middle of a chunk. The first answer after loading a model can take minutes: no 60-second silence limit here, show "Loading {model}" instead. Stopping is done by closing the connection.

## Pages

**Chat:** laid out as `reference/01`: list of chats in the panel, conversation on the stage at 15 / 24 (`DESIGN.md` section 4) and at most 72 characters wide, composer at the bottom with model choice. Own messages right in a flat card, answers without a box. Thinking text, if the model sends it, is folded away. Code blocks have "Copy". Every answer can show speed and length. Chats are stored in this app's database, can be renamed, searched and deleted.

**Models:** installed models with size, parameters, quantisation, last change, loaded or not. "Download model" by name, with progress per layer that survives closing the page. Delete is level 2.

**Model page:** try it, parameters, system text, template, licence, copy under a new name with own settings.

**Settings (D73):** everything Ollama can be told. Two places, and the page does not make anybody think about it:

- *Per model or chat, through the API:* every parameter of a model, its system text and template, how long it stays loaded, unload now.
- *Of the server:* its environment variables, for example where models lie, how many may be loaded at once, how many requests in parallel, the length of the context, which addresses it answers. The API does not offer them. They can be changed where our agent is (a file beside the service of systemd, restart, and back to the old ones if Ollama does not answer within a minute); elsewhere the page shows them with that reason. The complete list is read from the source of the installed version, not from this file.

**The account at ollama.com** (App settings, Cloud) belongs to the Ollama, not to a person: signed in is the key of that server. Whoever opens the link from `POST /api/me` gives it their account. That link and the account are shown only to those who may manage the app, and the link only if it leads to `https://ollama.com/`.

## Done when

- [ ] `docs/coverage/ollama.md` has a line for every setting and every call of the installed version, and none is without a place or a reason.

- [ ] A chat streams smoothly, can be stopped, and is complete after a page reload in the middle of an answer.
- [ ] A download survives closing the browser.
- [ ] Ollama being off never shows an empty chat list, since chats are ours.
