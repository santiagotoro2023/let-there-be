# Status

**Active phase:** 1 (design)

**Done:** phase 0. Machine check passed, all six reference images present and seen, all documents read, contradictions between them fixed (see Surprises).

Phase 1, point 1 (workspace and checks) and point 2 (tokens, fonts, licence file, contrast test). Point 3 except for one picture: nine background pictures, the grain and three logos (`scripts/artwork/`, chosen: `gap`). Point 4: the shell and all components in `apps/web/src/ui/`, seen at `/dev/gallery`, with browser tests in `tests/e2e/`. Point 5: the six reference screens rebuilt at `/dev/twins/1` to `/6`; `node scripts/twins.mjs` measures them against the originals, every line is within 2px (needs `pnpm dev`).

Point 6 in part: the app frame with rail, shortcuts and status bar, Home in its four states ("Sample data" in the status bar switches), error pages. Sample data is in `apps/web/src/sample/`.

**Not done:** a picture of a rose window (none found under CC0 yet, `DESIGN.md` section 9 lists it), the pictures judged behind the real window, the last pages of point 6 (their addresses exist in `app/router.tsx` and still show "This page does not exist."), and points 7 and 8 of phase 1.

**Surprises:** contradictions found while reading, fixed on 29.12.2026:

- Column widths in `DESIGN.md` did not match Hermes or the screenshots (D56).
- AdGuard Home was needed in the wizard long before its recipe was planned (D57).
- Invited people could not skip the second factor, although only owner and admins must have one (D37).
- The helper's icon had two places. It is in the rail.
- The contrast test corrected the blue link colour, the hover of the accent button and the selected card with bright accents. White uploads are held back behind the rail (`DESIGN.md` sections 3 and 9).
- Measured in the screenshots and corrected in `DESIGN.md`: logo size, first rail button, row heights, small buttons, panel buttons, composer colour, gaps between sections, and that the dark end of the artwork is a tone of the accent instead of black.
- The selected card in the list panel is indigo in the reference, because it takes the colour of that agent. Ours takes the accent.
- Chat text size, unit of memory and two section numbers differed between files.

**Next step:** on the branch `phase-1-design`, the rest of point 6, each with `docs/ux/<page>.md` first: search, sign-in, the wizard, the tour with the help menu, alerts and activity. Then points 7 and 8.

Done of point 6: Home, Add app, an app's page in the catalogue, installing and connecting, an app's settings, settings with Appearance, users, roles, networks and About, machines with the VM page, hosts, map, NGINX sites with difference and countdown, Paperless documents, chat and the helper. "Sample data" in the status bar also changes who is signed in. In the sample, a target that ends in `.invalid` shows how NGINX refuses a change.

Not in the prototype on purpose: size of the interface and choice of fonts (`docs/CUSTOMISING.md` section 2), the other settings pages, certificates and history of NGINX, trash and bulk edit of documents, attachments in chats. Run single browser tests with `pnpm exec playwright test e2e/<name>`.

## Phase log

| Phase | Started | Finished | Notes |
|---|---|---|---|
| 0 | 29.12.2026 | 29.12.2026 | Pushed on 29.12.2026 |
| 1 | 29.12.2026 | | |

## Waiting for the owner

Questions and steps only the owner can do, with the date and what they block.

- Phase 2, before the CI files are pushed: GitHub refuses workflow files from this sign-in. The owner runs `gh auth refresh -h github.com -s workflow` once.
