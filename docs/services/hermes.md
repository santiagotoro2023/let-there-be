# Hermes Agent

Phase 6. Group Chat and AI, beside Ollama. It runs all the time (D32). Headline on Home: "Waiting for you" if an approval is open, else running tasks.

## Read first

The project's API server page for the installed version, and `GET /v1/capabilities` on the owner's instance.

## Installing

Own VM, because Hermes can run commands: it must be able to break only its own machine. The recipe follows the project's own installation guide for a server and switches on the API server. The key for a model provider is typed into our form and goes into the agent's file. If Ollama is installed, offer it as the model.

Hermes in its desktop app on the owner's computer can be connected as well.

## Connection

- The app talks to the Hermes **agent**, not to the desktop window. On the Hermes machine: `API_SERVER_ENABLED=true`, `API_SERVER_KEY=<long random key>`, and `API_SERVER_HOST` set to an address this app can reach. By default it only listens on its own machine, on port 8642.
- Header `Authorization: Bearer <key>`. Leave browser access (CORS) off: only our server calls it.
- **This key allows terminal commands on the Hermes machine.** The connection sheet says this in one sentence. Advise at least 32 random characters, a firewall rule for this app only, and TLS in front if it crosses a network the owner does not control.
- With several profiles, each `/p/<profile>/` has its own key.

## Calls

| For | Call |
|---|---|
| State | `GET /health`, `GET /health/detailed`, `GET /v1/capabilities` |
| Chats | `GET`, `POST /api/sessions`; `GET`, `PATCH`, `DELETE /api/sessions/{id}`; `GET /api/sessions/{id}/messages`; `POST .../fork` |
| Send a message | `POST /api/sessions/{id}/chat/stream` with `{"input": "..."}`. Server-Sent Events: `assistant.delta`, `tool.started`, `tool.completed`, `tool.failed`, `run.completed`, `run.failed`, `run.cancelled` |
| Runs | `GET /v1/runs/{id}`, `/events`, `POST .../stop` |
| Approvals | `POST /v1/runs/{id}/approval` with `request_id`, `execution_generation`, `choice`. Both IDs come from `pending_controls` in `GET /v1/runs/{id}`. 409 means outdated: load again |
| Scheduled jobs | `/api/jobs`, `/api/jobs/{id}`, `/pause`, `/resume`, `/run` |

## Pages

**Chat:** the same page as for Ollama, so the owner learns it once. The composer shows which one answers. Tool use appears as one quiet line that opens to show details. Unknown events are ignored and logged, never shown raw.

**Approvals:** shown inside the chat and as an alert. The exact command in code font, "Allow once" and "Deny". Never a preselected answer, never "always allow" from this app.

**Jobs:** list with schedule in words, last result, next run. Pause, run now, edit.

**Settings:** models and providers, tools and their approvals, memory, skills, connected messengers, MCP servers, as far as the API offers them. Compare with the menus in Hermes for the coverage file. Hermes is the model for our look, so these pages must stand beside the original without shame.

**Lab tools:** `docs/HELPER.md`.

## Done when

- [ ] Chat, tool use, stop and approval work against the owner's version.
- [ ] A chat started in Hermes Desktop appears here, and the other way round, if the version supports it. If not, the limit is written down.
- [ ] An outdated approval is refused with a clear message.
