# Testing

## Levels

| Level | Tool | Covers |
|---|---|---|
| Unit | Vitest | Conversions, formats, permissions, credential removal, NGINX template, texts |
| Contract | Vitest + msw | Each connector against recorded answers, including errors, timeouts, broken JSON, missing fields, wrong version |
| Agent | Go tests + real NGINX, WireGuard, OpenVPN and Docker | The whole change procedure, with a crash forced after every step |
| Engine | Vitest + Docker, later Proxmox | Every step of an installation: repeated, interrupted, undone |
| Recipe | `pnpm recipe test` | `docs/RECIPES.md`, "Tested means" |
| Look | Playwright, `/dev/twins` | Our twins of the reference screens against saved pictures of themselves |
| End to end | Playwright | The flows in each phase's list, against the fake services, at 1024 and 1440px, in both languages, for each role |
| Accessibility | axe in Playwright | Every page. No violations |
| Real | Script and browser | Each connector against the real, installed app in the test lab (`docs/TESTLAB.md`) |
| Real, in Docker | `pnpm test:real` | Single sign-on against the real Keycloak. Files end in `.real.ts`. Before each release and after changes to sign-in |
| Deployment | `scripts/test-deploy.sh` | On a fresh Debian 13 with systemd in Docker: install, install again, back up, update, two updates that break and go back by themselves, a new master key, a restore on an empty machine. After every change to `deploy/`, and in CI |
| Walks | By hand, in the browser | `docs/UX.md` section 4, at the end of each phase |

## Fakes

`fakes/<id>` are small servers that behave like the real service: state changes, tasks that take time, errors on request (`POST /__fake/fail`). They are built from recorded answers, not from memory.

Recording: a script calls the app in the test lab, which holds only our sample data, replaces addresses and tokens, and writes the fixtures. Never record from an installation with a person's real data.

## Rules

- A bug gets a failing test first, then the fix.
- No test sleeps for a fixed time. Wait for a condition.
- No snapshot tests of whole pages. Test what a person sees or does.
- `pnpm e2e` builds the web app and gives every worker a real server of its own (`tests/house.ts`): fresh folder, random port, the real security headers, and four people made over HTTP. Marco is the owner, Luca an admin, Anna a member in the group Family, Nina a guest. A test that changes somebody makes a person of its own first. Passkeys come from Chromium's virtual authenticator. `scripts/look.mjs`, `walks.mjs` and `speed.mjs` use the same servers and need no `pnpm dev`.
- `pnpm check` and `pnpm e2e` never reach a real service. The run fails if a request leaves the machine. Tests against the lab are separate commands.
- Security rules in `docs/SECURITY.md` each have a test, named after the section. Which one: `docs/coverage/security.md`.
- After a failure rerun only the failed tests while fixing, then the full set once before the commit.

## Browser

Playwright uses the installed Chromium at `/usr/bin/chromium` (`launchOptions.executablePath`), so it does not download its own. At the end of each phase also run `scripts/test-browsers.sh`: Firefox and WebKit, the engine of Safari, in Playwright's own container.

## At the end of a phase

`pnpm check`, `pnpm e2e`, `pnpm build`, `pnpm audit`, size limits, then the `let-there-be-check` skill on every new page. Report real output, including what failed.
