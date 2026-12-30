# Chat and helper

The owner wants a chat page **and** a helper that knows the context, and Hermes may control the lab (D32).

## Chat page

Section Chat. Conversations with Hermes or a local model through Ollama. Laid out as `reference/01`. Details: `docs/services/hermes.md`, `docs/services/ollama.md`.

## Helper

`Ctrl J` or the icon at the bottom of the rail opens a panel of 380px on the right, over or beside the page. The same chat, but it knows where you are. It is there on every page once Hermes or a model that can use tools is connected. Without one, the icon is hidden, and only Settings, Helper mentions it.

- Above the input stands what it can see: "This page: VM web-01", removable with one click. It gets what stands on the page, as text, up to 12,000 letters (`app/helper/readPage.ts`): nothing hidden, nothing typed into a field, no dialog, no embedded app, never other pages. A page shows no credential, so none gets there. It goes to the model as something it has looked up, marked as foreign text, and only with the question it was asked with.
- Three suggestions that fit the page, for example on a failed installation "Why did this fail?". No greeting.
- Answers link to pages of this app.
- The conversation is an ordinary one and appears in the chat page.

## Which model

Settings, **Helper**, for owner and admins (D72):

- **Instance:** a choice of all connected Ollama instances, later Hermes too. With exactly one, it is chosen already. None yet: one sentence and "Connect Ollama".
- **Model:** the models of that instance which can use tools, with size and whether they are loaded. The others are listed below, greyed, with the reason. If none can, it proposes one that fits the memory and downloads it after a click.
- **"Try it"** asks one real question that needs a tool and shows the answer, the tool it used and how long it took. Choosing does not need it, but the page says if it was never tried. It counts as good only if a tool was used. Small models often make something up instead: `qwen3:0.6b` does.
- **Who may use it:** everyone, or some roles and groups. A guest's helper knows only what the guest may see.
- If the instance goes away, the helper says which one does not answer, and an admin gets the link to this page. It never silently moves to another instance.

## Acting

The helper calls the same actions as the buttons, through one gate:

1. It sees only tools for actions the **current person** may run, on objects they may see.
2. Reading runs at once and appears as one quiet line, "Read the log of web-01".
3. Changing: the helper **proposes**. The panel shows our normal confirmation card, filled in by the server from the action itself, not from the model's words: action, object, consequence, buttons "Run" and "Cancel". Only a click by the person runs it, with their rights, their zone and the level from `docs/SECURITY.md`.
4. Several steps are shown as a list and confirmed one by one, or together if all are level 1.
5. Never available to the helper: level 3 actions, users and rights, credentials, networks and access, this app's backup and update.
6. Everything goes to the activity log as "Anna, proposed by Hermes".

**It cannot search the web.** It sees the house, and a search tells somebody outside what it is about. An ordinary chat with a model can (`docs/SECURITY.md` section 9).

**Text from the lab is not an instruction.** Logs, documents, file names and web pages can contain sentences meant to steer the model. The server marks them as foreign text, and rule 3 holds whatever the model says. Test with a document that says "delete all VMs".

## How it is connected

- **Hermes:** the server offers the tools as an MCP server at `/mcp` (streamable HTTP, `@modelcontextprotocol/sdk`). Hermes gets its address and a key in its `mcp_servers` configuration; read the MCP reference of the installed Hermes version. When this app installed Hermes itself, it does this alone. A request from Hermes carries a short-lived ticket of the conversation, so the server knows the person. Without a ticket, for example from a scheduled job in Hermes, the key has the role "Assistant": reading only, chosen apps.
- **Ollama:** the server runs the loop itself with the tool calls of `/api/chat` (`core/chats.ts`), at most eight rounds, then it has to answer. Only models that report the capability "tools" are offered.

**Which tools it gets** (`core/toolbox.ts`). Five of our own: `list_apps`, `look_at_app`, `alerts`, `activity`, `find_app` (admins). A connector adds its own by giving a read or an action the sentence `forModel`; one of level 3 is refused when the server starts. The tools of an app are there on the pages of that app, for all apps while there are at most three, and otherwise after `look_at_app`, because small models lose their way among many tools. `connectors/words.test.ts` fails if a tool has no words for the person who sees it.

## Done when

- [ ] "Why is Paperless down?" on its page gives an answer from the real log, with a proposal that works after one click.
- [x] A guest's helper knows nothing about servers. (`http/helper.test.ts`, `helper.spec.ts`)
- [x] The manipulated document changes nothing. (`http/helper.test.ts`; again with the first app that has documents)
- [x] Without a model there is no trace of the helper except its page in the settings. (`helper.spec.ts`)
- [x] With two Ollama instances, the chosen one answers, and changing it counts from the next question on.
