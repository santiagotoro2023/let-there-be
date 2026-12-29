# Ollama

Phase 6. Group Chat and AI. Headline on Home: the loaded model, or "No model loaded".

## Installing

Own VM, because models need much memory. With a GPU on the host: offer it, explain what must be set on the host (`docs/PROVISIONING.md` section 4). Without one: say honestly that answers will be slow, and suggest a small model that fits the memory. The first model is part of the installation. The size of the test machine decides what can be tested (O2).

## Connection

- Base address `http://<host>:11434`. The local API has **no login**. Whoever reaches the port can use it. Tell the owner to allow only this app's address in the firewall, and check in the connection test whether it is still open to others as far as this can be seen.
- Check: `GET /api/version`.

## Calls

`GET /api/tags` (installed), `GET /api/ps` (loaded, with memory and expiry), `POST /api/show`, `POST /api/chat`, `POST /api/pull`, `POST /api/copy`, `DELETE /api/delete`.

`/api/chat` and `/api/pull` answer with one JSON object per line. Read them as a stream, and handle lines cut in the middle of a chunk. The first answer after loading a model can take minutes: no 60-second silence limit here, show "Loading {model}" instead. Stopping is done by closing the connection.

## Pages

**Chat:** laid out as `reference/01`: list of chats in the panel, conversation on the stage at 15 / 24 (`DESIGN.md` section 4) and at most 72 characters wide, composer at the bottom with model choice. Own messages right in a flat card, answers without a box. Thinking text, if the model sends it, is folded away. Code blocks have "Copy". Every answer can show speed and length. Chats are stored in this app's database, can be renamed, searched and deleted.

**Models:** installed models with size, parameters, quantisation, last change, loaded or not. "Download model" by name, with progress per layer that survives closing the page. Delete is level 2.

**Model page:** try it, parameters, system text, template, licence, copy under a new name with own settings.

## Done when

- [ ] A chat streams smoothly, can be stopped, and is complete after a page reload in the middle of an answer.
- [ ] A download survives closing the browser.
- [ ] Ollama being off never shows an empty chat list, since chats are ours.
