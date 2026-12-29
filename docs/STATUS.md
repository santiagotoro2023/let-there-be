# Status

**Active phase:** 1 (design)

**Done:** phase 0. Machine check passed, all six reference images present and seen, all documents read, contradictions between them fixed (see Surprises).

Phase 1, point 1 (workspace and checks) and point 2 (tokens, fonts, licence file, contrast test). Point 3 except for one picture: nine background pictures, the grain and three logos (`scripts/artwork/`, chosen: `gap`). Point 4: the shell and all components in `apps/web/src/ui/`, seen at `/dev/gallery`, with browser tests in `tests/e2e/`. Point 5: the six reference screens rebuilt at `/dev/twins/1` to `/6`; `node scripts/twins.mjs` measures them against the originals, every line is within 2px (needs `pnpm dev`).

Point 6: all main screens, clickable, with sample data from `apps/web/src/sample/`.

**Not done:** a picture of a rose window (none found under CC0 yet, `DESIGN.md` section 9 lists it), the pictures judged behind the real window, points 7 and 8 of phase 1.

**Surprises:** contradictions found while reading, fixed on 29.12.2026:

- Column widths in `DESIGN.md` did not match Hermes or the screenshots (D56).
- AdGuard Home was needed in the wizard long before its recipe was planned (D57).
- Invited people could not skip the second factor, although only owner and admins must have one (D37).
- The helper's icon had two places. It is in the rail.
- The contrast test corrected the blue link colour, the hover of the accent button and the selected card with bright accents. White uploads are held back behind the rail (`DESIGN.md` sections 3 and 9).
- Measured in the screenshots and corrected in `DESIGN.md`: logo size, first rail button, row heights, small buttons, panel buttons, composer colour, gaps between sections, and that the dark end of the artwork is a tone of the accent instead of black.
- The selected card in the list panel is indigo in the reference, because it takes the colour of that agent. Ours takes the accent.
- Chat text size, unit of memory and two section numbers differed between files.

**Next step:** finish points 7 and 8 of phase 1 on the branch `phase-1-design`.

- Done: all 27 pages pictured in eight views (`node scripts/look.mjs`, needs `pnpm dev`, writes `.review/look/`). Nothing scrolls sideways, the console is empty, no request to another server. Home, wizard, Add app and VM were looked at closely, the pictures of the other pages were not yet.
- `/impeccable critique`, in one pass: the wizard card jumped between steps and hid the figure, descriptions in Add app were cut off, widgets on Home hid their last line, times on the chart were cut off at the edge, yellow meters did not say what they mean. All changed and seen in pictures. Copy buttons did nothing when the page was opened by IP address; `copyText` in `ui/` solves that. Rejected: "AI purple" for the selected card and the 2px offset of the list title, both are as in Hermes (`DESIGN.md`).
- To look at it from another machine: `pnpm dev --host 0.0.0.0`, then the address of the build machine with port 5173.
- Open: the pictures of the other pages, the three walks with their numbers, the report of the critique, then show the owner and wait.

All pages of point 6 exist and are clickable. "Sample data" in the status bar switches between the states, changes who is signed in, and opens the first setup, an invitation and the sign-in page. Two endings show what goes wrong: a target or a domain that ends in `.invalid` is refused. Nextcloud fails to install.

Not in the prototype on purpose: size of the interface and choice of fonts (`docs/CUSTOMISING.md` section 2), the settings pages without a sample behind them, certificates and history of NGINX, trash and bulk edit of documents, attachments in chats, groups and pins in the sidebar. The list of DNS providers in the wizard is an example; phase 4 decides which ones work.

Run single browser tests with `pnpm exec playwright test e2e/<name>`.

## Phase log

| Phase | Started | Finished | Notes |
|---|---|---|---|
| 0 | 29.12.2026 | 29.12.2026 | Pushed on 29.12.2026 |
| 1 | 29.12.2026 | | |

## Waiting for the owner

Questions and steps only the owner can do, with the date and what they block.

- Phase 2, before the CI files are pushed: GitHub refuses workflow files from this sign-in. The owner runs `gh auth refresh -h github.com -s workflow` once.
