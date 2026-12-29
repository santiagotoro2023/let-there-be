# One house, not many apps

The owner: "it needs to be a whole ecosystem centrally used from let there be", "make it all synergize" (D67). Whoever uses Let There Be asks for a result, and does not think about which app does which part.

**Nothing about the single services here has been confirmed against a real installation.** Read their descriptions first (`docs/services/README.md`), then correct this file.

## How two apps get to know each other

- Each connector says what it **gives** and what it **takes**, in a few shared kinds: `films`, `series`, `music`, `books`, `games`, `photos`, `documents`, `payments`, `downloads`, `models`. The core matches them. A connector never knows another one (`docs/ARCHITECTURE.md`, boundaries), so a new app fits with all existing ones without changing them.
- Is a pair complete, one line offers it, once, on both apps' pages and at the end of an installation: "Connect with {name}", with one sentence saying what will then happen. Installed by us: on by default, and folders, addresses and keys are set up by us. Connected by hand: we ask only for what cannot be worked out.
- Every app page has "Works with": its connections, whether each works right now, the last thing it did, a switch. Separating two apps never deletes data.
- The Map (`docs/SCREENS.md` section 6b) shows the connections, so that "what breaks if I stop this?" includes them.
- **Rights hold across apps.** A connection never shows somebody what they may not see in the other app. Who may read a document but not the budget sees the document and no word about the budget.
- What a connection does stands in the activity log with its own name, for example "Paperless-ngx and budget", and can be undone where the app allows it.
- Is one side down, the other keeps working and says what waits. Nothing gets lost: open work is a task (`docs/ARCHITECTURE.md`, live data).

## What works together

| Together | What people get | Phase |
|---|---|---|
| qBittorrent and Jellyfin | A finished film is on the TV by itself (D62) | 7 |
| Requests, downloads and Jellyfin | Ask for a film, series or album, get an alert when it is ready (D64) | 7 |
| Requests, downloads and RomM | The same for games: ask, download, sorted by console, playable from RomM | 7 |
| Paperless-ngx and the budget | An invoice or receipt becomes a proposed entry: amount, date, who. One click books it, and the entry opens the document. Is a payment already there, the two are linked instead | 8 |
| Paperless-ngx and a local model | Title, sender, date, tags and amount are proposed for new documents. Questions about one's own documents, with the source | 6 |
| Local model and everything | The helper finds, explains and proposes across all apps, see below | 6, grows with each app |
| Nextcloud and Paperless-ngx | A folder or a button "Send to documents" | 8 |
| Nextcloud, Immich and Jellyfin | The same libraries, without a second copy | 8 |
| Every app and the gateway | Own address, certificate, one sign-in where the app supports it | 4, 5 |
| Every app and us | One search, one list of alerts, one backup, one place for rights | 2 |

Later apps join by saying what they give and take. For everything that is more special than this table there are Home Assistant and n8n in the catalogue. We do not build an editor for rules.

## Two budget apps

Actual Budget and Firefly III are both supported (D68). Most people have one of them. The connector says `payments`, and nothing else in the app knows which one it is.

- With both, a new payment goes to one of them. Each person chooses which, once, at the first booking, and changes it under "Works with". Never to both: money would count twice.
- Pages, search and the helper show both, and say where a number comes from. They never add up amounts across the two.
- A document knows in which app its payment stands. Changing the choice later moves nothing.
- What only one of them can do stays with that one, and is not imitated for the other.

## Games

- Games are a fourth kind in "Requests and downloads" (`docs/services/requests.md`), with the console as an extra question. The page, approval, limits and alerts are the same.
- **Before phase 7:** Radarr, Sonarr and Lidarr do not know games. Find out what Prowlarr can search for them and how RomM wants its folders and learns about new files. Is there no reliable way to choose a release automatically, games are always chosen by hand, and the page says so.
- As with films: we bring no sources, suggest none, and what people download is their responsibility. BIOS files are never downloaded by us.

## The helper as the thread through everything

It uses the same actions and the same gate as in `docs/HELPER.md`. With a local model through Ollama, nothing leaves the house. It should be able to do this, and each line is a test:

- "What did the electricity cost this year?" Adds up documents and budget entries, and shows which.
- "Something funny for tonight that we haven't seen." Looks in Jellyfin, and offers to request something if nothing fits.
- "Get the second season." Proposes the request. The person clicks.
- "Why is everything so slow?" Sees that a download fills the disk or the line, and proposes to slow it down.
- "What do I still have to pay?" Unpaid invoices from the documents that have no entry in the budget.

Money and documents are personal: the helper reads them only for the person who asks, never for jobs without a person, and says beforehand if the chosen model is not running in the house.

## Done when

- [ ] Every line of the table was tried in the lab from one end to the other, with one side down in between.
- [ ] From an empty lab to "ask for a film and see it" nobody opened the original page of an app, or typed a path, a port or a key.
- [ ] Somebody without rights to the budget finds no trace of it in documents, search, alerts and helper.
- [ ] A new connector with `gives` and `takes` is offered to all fitting apps without a change in any other connector. Proven with a test.
