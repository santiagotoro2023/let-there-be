# qBittorrent

Phase 7, together with Jellyfin (D62). Group Media. Headline on Home: "{n} downloads", or nothing.

Read first: the WebUI API page for the installed version in the project's wiki (`github.com/qbittorrent/qBittorrent/wiki`), its page on API keys (from 5.2.0), and `github.com/qbittorrent/docker-qbittorrent-nox`. Read in December 2026. **Seen word for word:** sign-in, `app/*`, `sync/maindata` and the names of the settings. **Not yet confirmed:** everything marked with ? below.

## Installing

- Image: the project's own, `qbittorrentofficial/qbittorrent-nox`, by version and digest. Volumes `/config` and `/downloads`, web page on 8080, torrents on 6881 (TCP and UDP).
- Trust group `media`, on the same machine as Jellyfin, so that both see the same library.
- `QBT_LEGAL_NOTICE=confirm` accepts the project's legal notice. The person accepts it, not we: the sheet shows it and has a box to tick.
- The first password stands in the container's log. `setup()` reads it there, sets a random one and stores that in the vault.
- Stopping takes time, because it writes its state: up to 1800 seconds are recommended by the project. An update waits for it.
- **The port for torrents** is the one exception to "no port except through NGINX" (`docs/RECIPES.md`). Closed by default: downloads work without it, only slower. Opening it in the home network is a switch under "Advanced" that says so.
- The web page itself is never offered to the internet.

## Together with Jellyfin

The point of having both: a finished film is on the TV without anybody copying anything. How connections between apps work in general: `docs/PROVISIONING.md` section 7.

1. **Either order.** Installing one while the other is there offers "Connect with Jellyfin" (or "with qBittorrent"), switched on. Installing only one offers the other in one line, once. Both can be connected and separated later on either app's page.
2. **One folder, two rights.** qBittorrent writes into the libraries `films`, `series` and `music`, Jellyfin only reads them. One category per library, each with its folder as save path.
3. **Nothing unfinished in the library.** `temp_path_enabled` and `temp_path` keep running downloads in the app's own folder, on the same disk, so that moving a finished one takes no time.
4. **It appears by itself.** Our server sees that a download is finished and calls Jellyfin's `POST /Library/Refresh`. We do not use `autorun_program`: a command inside the container would need Jellyfin's key there.
5. **Deleting asks twice.** "Remove from the list" keeps the file. "Remove and delete the film" is level 2 and says that it disappears from Jellyfin too.
6. **Separating** keeps all files where they are and says so.

## Connection

- `/api/v2/<group>/<method>`, only GET and POST. `POST auth/login` with `username` and `password` sets a cookie. Its name differs between versions: use the one that comes back. Success is 200, from 5.2.0 on 204. 403 means blocked after too many attempts: do not try again by ourselves.
- From 5.2.0 on there are API keys. Prefer them if they can be limited.

## Calls

`GET app/version`, `GET app/webapiVersion`, `GET app/preferences`, `POST app/setPreferences` (`json`), `GET sync/maindata` (`rid`, sends only what changed: use it for the live list).

? `torrents/info`, `torrents/add` (`urls`, `torrents`, `savepath`, `category`), `torrents/stop`, `torrents/start`, `torrents/delete` (`hashes`, `deleteFiles`), `torrents/createCategory`, `transfer/info`, `transfer/setDownloadLimit`, `transfer/setUploadLimit`.

Settings: `save_path`, `temp_path`, `temp_path_enabled`, `dl_limit`, `up_limit` (KiB/s), `web_ui_username`, `web_ui_password` (can only be written).

## Pages

**Downloads:** name, progress, speed, time left, library. Filter by running, finished, stopped, with an error. "Add": paste a magnet link or drop a file, choose films, series or music.
**One download:** files (choose which), speed, sources, folder, stop, start, remove. When finished: "Watch in Jellyfin".
**Settings:** speed limits with times of day, how long to keep sharing, folders, and everything else its API offers.

We have no search for torrents and suggest no sources. What people download is their responsibility, and the app does not comment on it.

Members can add downloads if the owner grants it. Guests never see this app.

## Done when

- [ ] From nothing to both apps, connected, without typing a path or a password.
- [ ] A legal torrent (a Debian image for the download, a film in the public domain for the way to Jellyfin) appears in Jellyfin by itself within a minute after it is finished.
- [ ] Jellyfin cannot write into the library. Tested.
- [ ] Unfinished files never show up in Jellyfin.
- [ ] Connecting and separating work in both directions, and with a Jellyfin that existed before.
- [ ] `pnpm recipe test qbittorrent`, also with a download running while it updates.
