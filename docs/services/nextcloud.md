# Nextcloud

Phase 8. Group Files and photos. Headline on Home: used storage.

## Installing

Own VM. Official images of Nextcloud, PostgreSQL and Redis, the background job as its own container, `trusted_domains` and `trusted_proxies` set from the site, uploads up to 16 GB through NGINX. Its own checks (administration overview) must end without a warning. Accounts are made by `setup()`, each person gets an app password through the login flow or, when we created the account, directly.

## Connection

- Login Flow v2: `POST /index.php/login/v2`, open the returned address in a new tab, poll the returned endpoint until it answers 200 with server, login name and app password. The answer comes once, the token lives 20 minutes, 404 means "not yet". The owner never types the real password here.
- Basic authentication with login name and app password. OCS calls also need `OCS-APIRequest: true`.
- On "Disconnect" delete the app password: `DELETE /ocs/v2.php/core/apppassword`.

## Calls

- Files over WebDAV at `/remote.php/dav/files/{user}/`: `PROPFIND` with `Depth: 1` and an explicit list of properties, `GET`, `PUT`, `MKCOL`, `MOVE` and `COPY` with a full `Destination`, `DELETE`. Folder as ZIP: `GET` with `Accept: application/zip`.
- Large files: chunked upload as in the developer manual, from 50 MB.
- Shares: `/ocs/v2.php/apps/files_sharing/api/v1/shares`. Trash, versions and search: see the WebDAV section of the manual.

Parse XML with `fast-xml-parser`, entities off.

## Pages

**Files:** folder path at the top, list or thumbnails, upload by dropping, new folder, rename, move, download, share by link with password and end date, favourites, trash.
**File:** preview for images, PDF, text, audio and video, versions, shares. Office files: "Open in Nextcloud".

**More of Nextcloud:** calendar and contacts (CalDAV, CardDAV), tasks, notes, activity, users, groups, quotas, installed apps, server settings and its warnings. Each only if that Nextcloud app is installed. Order: files, sharing, users, calendar, contacts, the rest.

## Traps

- `Overwrite` defaults to true for `MOVE` and `COPY`. Always send `Overwrite: F` and ask on conflict.
- Use the ETag on upload (`If-Match`), so a newer version is never overwritten silently.
- Names contain spaces, umlauts, `#` and `%`. Encode each path part. This has its own tests.

## Done when

- [ ] Upload of a 5 GB file works, can be paused by a lost connection and continues.
- [ ] Moving onto an existing name asks.
- [ ] Deleted files can be brought back from this app.
