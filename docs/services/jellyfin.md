# Jellyfin

Phase 7. Group Media. Headline on Home: "{n} watching now", or nothing.

## Installing

On your devices (`docs/SCREENS.md` section 6): the Jellyfin app on the TV, with the address. An empty library offers the network folder (D61) and qBittorrent (`docs/services/qbittorrent.md`).

Trust group `media`. Reads from libraries (`docs/PROVISIONING.md` section 7): the sheet asks which folders hold films, series and music, or creates them. The setup calls replace Jellyfin's own first-run pages; look them up in the `Startup` part of its API. With a GPU: offer hardware conversion.

## Connection

- Header `Authorization: MediaBrowser Token="<token>", Client="Let There Be", Device="Server", DeviceId="<stable id>", Version="<app version>"`.
- The older `X-Emby-Token`, `X-MediaBrowser-Token` and `api_key` forms are off since Jellyfin 12. Never use them.
- An API key from the Jellyfin dashboard has administrator rights. Say so. Better: sign in once with `POST /Users/AuthenticateByName` or Quick Connect (`POST /QuickConnect/Initiate`) as a separate user and store only the returned token. One token per `DeviceId`.
- Generate types from the owner's own server: `/api-docs/openapi.json`.

## Calls

`GET /System/Info/Public`, `GET /System/Info`, `GET /Users/Me`, `GET /UserViews`, `GET /Items` (always with `includeItemTypes`, since 12 changed how `recursive` behaves), `GET /Items/Latest`, `GET /UserItems/Resume`, `GET /Items/{id}`, `GET /Items/{id}/Images/{type}`, `GET /Items/Counts`, `GET /Sessions`, `POST /Sessions/{id}/Playing/{command}`, `POST /Sessions/{id}/Message`, `POST /Library/Refresh`, `GET /ScheduledTasks`, `POST` and `DELETE /ScheduledTasks/Running/{id}`, `GET /System/ActivityLog/Entries`.

## Pages

**Overview:** now playing (who, what, device, position, direct or transcoded with the reason) with pause, stop and message. Then continue watching, then recently added.
**Library:** posters in their true ratio, filter by type, genre, year, seen or not. Search.
**Title:** picture, text, seasons and episodes, file details, "Play", mark as seen, favourite.
**Server:** scan library, scheduled tasks, last activity.

Posters come through our server at the size needed, with a cache on disk of at most 500 MB. The artwork of a film never tints the page.

**Playing (D09):** a player on our own page: Jellyfin decides with a device profile whether the file is sent as it is or converted, we play the stream with the browser's own player, with subtitles, sound tracks, chapters, next episode and position reported back. Start with what Chromium and Firefox can play directly. Formats that need more show "Play in Jellyfin" until they are done.

**Administration:** users and their rights, libraries, metadata, plugins, playback settings, networking, keys, logs.

## Done when

- [ ] A film starts within 3 seconds, can be jumped in, continues on another device where it stopped.

- [ ] Connected with qBittorrent in both directions, see there.
- [ ] Pausing a running film from this app works.
- [ ] A library with 5,000 titles scrolls smoothly.
- [ ] Without administrator rights, server pages are hidden, not broken.
