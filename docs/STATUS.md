# Status

**Active phase:** 2 (foundation)

**Done:** phase 0. Machine check passed, all six reference images present and seen, all documents read, contradictions between them fixed (see Surprises).

Phase 1, point 1 (workspace and checks) and point 2 (tokens, fonts, licence file, contrast test). Point 3 except for one picture: nine background pictures, the grain and the logo (`scripts/artwork/`, the hand, D60). Point 4: the shell and all components in `apps/web/src/ui/`, seen at `/dev/gallery`, with browser tests in `tests/e2e/`. Point 5: the six reference screens rebuilt at `/dev/twins/1` to `/6`; `node scripts/twins.mjs` measures them against the originals, every line is within 2px (needs `pnpm dev`).

Point 6: all main screens, clickable, with sample data. They are kept under the Git tag `prototype`.

Points 7 and 8: every page seen in both languages, at three widths and densities. Critique, walks and measurements below.

**Not done:** a picture of a rose window (none found under CC0 yet, `DESIGN.md` section 9 lists it).

**Surprises:** contradictions found while reading, fixed on 29.12.2026:

- Column widths in `DESIGN.md` did not match Hermes or the screenshots (D56).
- AdGuard Home was needed in the wizard long before its recipe was planned (D57).
- Invited people could not skip the second factor, although only owner and admins must have one (D37).
- The helper's icon had two places. It is in the rail.
- The contrast test corrected the blue link colour, the hover of the accent button and the selected card with bright accents. White uploads are held back behind the rail (`DESIGN.md` sections 3 and 9).
- Measured in the screenshots and corrected in `DESIGN.md`: logo size, first rail button, row heights, small buttons, panel buttons, composer colour, gaps between sections, and that the dark end of the artwork is a tone of the accent instead of black.
- The selected card in the list panel is indigo in the reference, because it takes the colour of that agent. Ours takes the accent.
- Chat text size, unit of memory and two section numbers differed between files.

**Phase 2 so far** (branch `phase-2-foundation`):

| Point | State |
|---|---|
| 1 Server, database, migrations, configuration check | done |
| 2 Sign-in, passkeys, codes, recovery, sessions, zones | done, also in the browser: wizard steps 1 to 4, sign-in, account page, "sign in again", "Sign out" in the rail |
| 3 People, groups, roles, rights, invitations | done. Server tested, with a table over every route (`http/routes.test.ts`). Single sign-on tested against the real Keycloak 26.8.4 (`pnpm test:real`). Pages for users, groups, roles, rights per app, single sign-on and networks are real |
| 4 Credentials, calls to services, activity log | done. The credential store (`core/credentials.ts`) waits for the first connector to use it. Deleting a person, resetting factors, removing a provider and opening the internet need a confirmation from the server |
| 5 Tasks, scheduler, events, alerts | done. Open pages follow what others change, the status bar says when the server is gone, alerts are real. The chip for tasks counts real ones and leads to the activity; the list with steps comes with the first real task (point 8, the backup) |
| 6 Connectors, tiles, catalogue, connecting, embedding | tiles, catalogue (102 apps, each with its logo), connecting, embedding, settings per app: done, on the server and in the browser. **Missing:** `defaultPort` and `detect` are empty in all catalogue files: look them up per app in its documentation. The gate for actions and protected things comes with the first connector that has an action (phase 3) |
| 7 Customising | **in work.** Done: settings per person on the server, defaults for everyone with fixed ones, undo of the last change, export and import, the tour once per person. The sidebar: own groups, names, icons, pins, hiding (`apps/web/src/app/sidebar/`, Settings, Sidebar). Home: more pages with tabs, settings per widget, note, bookmarks, chosen favourites and quick actions (`apps/web/src/pages/home/`, `widgets/`). Look: interface size, fonts, strength of cards and lines, a picture that changes daily, own pictures as background and as icons of apps (`core/uploads.ts`), own looks with a name, as a file or offered to everyone, start page, keys of one's own for every shortcut (`app/keys.ts`), and what the bell speaks of: per app and per kind, at once, later or never, with quiet hours (`app/hearing.ts`). Lists keep columns, order, widths, sorting and named filters (`app/lists.ts`; give a `Table` the `arrangement` of `useList('<name>')`). Pages of `app/pages.ts` can be pinned, groups unfold in the sidebar with names, and the search has favourites (`Ctrl D`). The app's own texts can be changed one by one (Appearance, Expert; `i18n/index.ts` puts them over ours). Section 2 of `docs/CUSTOMISING.md` is built. Of section 6, only "everything by keyboard alone" is not gone through yet; the extremes are in `tests/e2e/extremes.spec.ts`. Start page, tabs and refresh interval per app come with the first connector that has pages (phase 3) |
| 8 | done: image, installer, command on the machine, backup, restore, update with its way back, pages for both |
| 9 | written: `ci.yml` (check, browser tests, image and `test-deploy.sh` on amd64 and arm64) and `release.yml`. The first run was green except for one browser test whose steps came in the wrong order; that is corrected. `release.yml` has never run |
| 10 Sample data | done, brought forward: mixing real and made-up apps would have been wasted work |

Passkeys are tested in Chromium with its virtual authenticator, not yet with a real fingerprint reader. The commands `reset-access <name>` and `new-key` exist in `main.ts`; their place in the image follows in point 8.

All apps of the catalogue have their pixel logo (D65). The ecosystem is planned in `docs/TOGETHER.md` (D67).

**Next step:** see that CI is green. The signature in `release.yml` is the one thing in `deploy/` that nobody has tried yet, because there is no release; publishing the first one needs the owner's yes. Then the keyboard walk of `docs/CUSTOMISING.md` section 6, the rest of point 6, a test for every rule of `docs/SECURITY.md`, and the seven points at the end of a phase. New settings go into `packages/shared/src/preferences.ts` and `apps/web/src/app/preferences.ts`; the pages for defaults and import list them from `pages/settings/settingWords.ts`. The first page is 245 KB of 250. Texts that it does not need stand in `i18n/enLater.ts` and `deLater.ts`, and a test watches over that.

**What is still made up:** nothing. Pages of later phases are gone until their phase. To bring one back: `git show prototype:<path>`, for example `apps/web/src/services/proxmox/`, `pages/apps/InstallSheet.tsx`, `pages/setup/LabSteps.tsx` (wizard steps 5 to 10), `app/helper/`. Their texts are in `i18n/en.ts` and `de.ts` of the same tag; a test refuses texts that no page uses. The wizard ends after step 4 with the tour on Home.

**To remember:**

- Migrations: every change of the schema gets its own file (`npx drizzle-kit generate --name <what>` in `apps/server`). Old files are never made anew: there are databases with accounts in them, also `.dev/`. Do not delete `.dev/` without looking who is in it.
- Opened from another machine, `pnpm dev` has no HTTPS. Sign-in works there, passkeys do not.
- An ID of a removed app can be given again. Older lines in the activity log then carry the same ID.

To look at it from another machine: `DEV_ORIGIN=http://<address>:5173 pnpm dev --host 0.0.0.0`, then that address. The first page asks for the setup code, which the server prints when it starts. Delete `.dev/` to begin again, which also deletes the accounts in it.

**The walks** (`node scripts/walks.mjs`, pictures in `.review/walks/`). Seconds are estimated from clicks and letters, without the installation itself. Only a real person shows where somebody hesitates.

| Who | Wants | Steps | Seconds | Stumbled over, now fixed |
|---|---|---|---|---|
| Somebody new | Set up, then their Jellyfin in here | 17 | 60 | Nothing |
| The owner | An app, its settings, the users, by keyboard | 9 | 21 | Nothing |
| Guest | Jellyfin | 1 | 3 | Nothing |
| Member | Paperless-ngx | 3 | 6 | Nothing |

The walks of the prototype (installing, a machine, a log, a film, a document) come back with their pages. What they had shown is fixed there.

**Speed** (`pnpm build && node scripts/speed.mjs`, limits in `docs/UX.md` section 5):

| What | Measured | Limit |
|---|---|---|
| First content after opening | 256 ms | 1000 ms |
| Page change, data known | 45 ms | 100 ms |
| Reaction to a shortcut | 28 ms | 100 ms |
| Search, pages and actions | 14 ms | 150 ms |
| JavaScript of the first page | 245 KB | 250 KB |

The size is tight. Questions ("Delete?"), the list of shortcuts and "sign in again" load on demand; search and tour can follow into files of their own. A lint rule keeps zod out of the browser: values that both sides need are in `packages/shared/src/wire.ts`.

Not measured: scrolling 5,000 rows and pages with new data. Both need a real service.

**Critique** of Home, wizard, Add app and VM, in one pass: the wizard card jumped between steps and hid the figure, descriptions in Add app were cut off, widgets on Home hid their last line, times on the chart were cut off at the edge, yellow meters did not say what they mean. All fixed. Rejected: "AI purple" for the selected card and the 2px offset of the list title, both are as in Hermes.

All pages of point 6 exist and are clickable. Two endings show what goes wrong: a target or a domain that ends in `.invalid` is refused. Nextcloud fails to install.

Not in the prototype on purpose: size of the interface and choice of fonts (`docs/CUSTOMISING.md` section 2), the settings pages without a sample behind them, certificates and history of NGINX, trash and bulk edit of documents, attachments in chats, groups and pins in the sidebar. The list of DNS providers in the wizard is an example; phase 4 decides which ones work.

Run single browser tests with `pnpm exec playwright test <name>`.

## Phase log

| Phase | Started | Finished | Notes |
|---|---|---|---|
| 0 | 29.12.2026 | 29.12.2026 | Pushed on 29.12.2026 |
| 1 | 29.12.2026 | 29.12.2026 | Approved by the owner (D63) |
| 2 | 29.12.2026 | | |

## Waiting for the owner

Questions and steps only the owner can do, with the date and what they block.

