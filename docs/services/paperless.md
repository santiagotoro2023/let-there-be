# Paperless-ngx

Phase 5. Group Documents. The first app with a recipe: it proves the whole chain from `docs/PROVISIONING.md`. Headline on Home: "{n} in the inbox".

## Read first

The schema of the owner's server at `/api/schema/view/`, and the project's `docs/api.md`.

## Connection

- Header `Authorization: Token <token>`. The owner creates the token in Paperless under "My Profile".
- Send `Accept: application/json; version=10` with every call. Supported today: 9 and 10. A 406 means the version does not fit: read `X-Api-Version` and `X-Version` from an authenticated answer, use 9 if needed, and show a notice below that.
- Advise a separate Paperless user with only the rights for documents, tags, correspondents and types, without user administration. Documents belong to users: explain that this user must be allowed to see them.

## Calls

| For | Call |
|---|---|
| List, filter, sort | `GET /api/documents/?page=&page_size=&ordering=&tags__id__all=&correspondent__id=&document_type__id=` |
| Search | `GET /api/documents/?text=` (simple) or `?query=` (full search language). Not `title_content`, it is being removed |
| Suggestions while typing | `GET /api/search/autocomplete/?term=&limit=` |
| One document | `GET`, `PATCH /api/documents/{id}/` |
| Files | `GET /api/documents/{id}/thumb/`, `/preview/`, `/download/` |
| Upload | `POST /api/documents/post_document/`, multipart, field `document`, optional `title`, `created`, `correspondent`, `document_type`, `tags` (repeat) |
| Follow processing | `GET /api/tasks/?task_id={uuid}`. Paged in version 10, plain list in version 9 |
| Several at once | `POST /api/documents/bulk_edit/` with `documents`, `method`, `parameters`. Methods: `modify_tags`, `set_correspondent`, `set_document_type`, `delete`, `reprocess` |
| Tags, correspondents, types, storage paths, saved views | `/api/tags/`, `/api/correspondents/`, `/api/document_types/`, `/api/storage_paths/`, `/api/saved_views/` |
| Numbers | `GET /api/statistics/` |
| Trash | `/api/trash/` (check in the schema) |

Bulk edits and uploads run in the background. An answer means "queued". Follow the task, and report failure with Paperless's own reason, for example a duplicate.

## Pages

**List panel:** Inbox, All documents, saved views from Paperless, then tags. Trash at the bottom.

**Documents:** search on top, filters for tag, correspondent, type and date. Two views: rows (title, correspondent, date, tags) and thumbnails. Selecting several shows a bar with Tag, Set correspondent, Set type, Delete. Drop files anywhere to upload. Progress appears in the status bar and on Home.

**Document:** the preview fills the left side (images as pictures, PDF drawn by pdf.js, see `docs/SECURITY.md` section 8), a 320px column on the right holds title, date, correspondent, type, tags, archive number, custom fields and notes. Every field saves by itself on leaving it, shows a small tick, and can be undone with `Ctrl Z`. `J` and `K` move through the current list, so an inbox can be worked through by keyboard. "Done" removes the inbox tag and opens the next one.

## Traps

- Dates: `created` is a date without a time from version 9 on. Never convert it to a time zone, or documents move by a day.
- Tags can be nested in newer versions. Read the schema.
- Previews can be large. Stream them, never load them into memory.
- Paperless asks for full object lists rarely. Load tags and correspondents once and cache them until something changes.

## Done when

- [ ] Upload by dropping and by choosing files, processing visible, a duplicate explained.
- [ ] Working through ten inbox documents needs only the keyboard.
- [ ] Full-text search shows the first results within a second on the owner's library.
- [ ] Bulk tagging 200 documents works and reports the real result.
- [ ] Delete moves to the trash and can be undone.
- [ ] Mail accounts and rules, workflows, custom fields, storage paths, users and rights, share links, and all settings are there, as in Paperless.
- [ ] From "Install" to the first uploaded document without a page of Paperless itself.
