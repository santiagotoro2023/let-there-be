# Let There Be: project instructions

One web app that installs, runs and connects self-hosted services, in one design. Brand: **Let There Be**. In code, references and the repository: `let-there-be`. Nothing else, see `docs/NAMING.md`.

The owner: "this will be my entire life for a while, so do not take any shortcuts", "it needs to be perfect". It will be open source (MIT). Finish each thing properly. No stubs, no fake data, no "good enough for now".

## Start of every session

1. Read `docs/STATUS.md`: active phase, what is unfinished.
2. Phase 0 active? Use the `let-there-be-start` skill now, whatever the first message says. No application code in phase 0.
3. Otherwise use `let-there-be-next`.

## Which file decides what

| Question | File |
|---|---|
| What did the owner decide, what is open? | `docs/DECISIONS.md` |
| What exactly did the owner say? | `docs/OWNER-WORDS.md` |
| Who is it for, what is in and out? | `PRODUCT.md` |
| How must it feel? | `docs/UX.md` |
| How does it look and behave? | `DESIGN.md`, then `reference/hermes/` |
| What is on each screen? | `docs/SCREENS.md` |
| Wizard and tour | `docs/FIRST-RUN.md` |
| What can users change themselves? | `docs/CUSTOMISING.md` |
| Versions, folders, data, API | `docs/ARCHITECTURE.md` |
| Sign-in, users, rights, credentials, dangerous actions | `docs/SECURITY.md` |
| Hosts, installing and running apps, data, backup | `docs/PROVISIONING.md` |
| How is an app installed? | `docs/RECIPES.md` |
| How does an app plug in? | `docs/CONNECTORS.md` |
| How do apps work together? | `docs/TOGETHER.md` |
| Which apps come when? | `docs/CATALOGUE.md` |
| What does one service need? | `docs/services/<service>.md` |
| The program inside app VMs, beside NGINX and VPN | `docs/AGENT.md` |
| Chat and helper | `docs/HELPER.md` |
| Words of the interface | `docs/COPY.md` |
| Tests, and where to test | `docs/TESTING.md`, `docs/TESTLAB.md` |
| What public code needs | `docs/OPEN-SOURCE.md` |

If two sources disagree: the owner's latest message, `docs/DECISIONS.md`, `docs/SECURITY.md`, `DESIGN.md`, other project files, user-level skills (`house-ui`, `human-copy`), plugin skills. Fix the losing file in the same commit and mention it in the next report.

## When to go ahead and when to stop

The owner said: stop "only if it has questions for me, if it feels sure it should go ahead." So **go ahead by default**, also from one phase to the next. Report and continue.

**There is one planned stop:** at the end of phase 1 the owner looks at the clickable design and says yes or what to change. No later phase starts before that yes. There is no other approval.

Apart from that, stop and ask only when one of these is true:

1. An entry marked `OPEN` in `docs/DECISIONS.md` blocks the next step, and no other work is left that it does not block.
2. The owner has to do something you cannot: type a credential into the app, run an installer on another machine, create an account.
3. The step cannot be undone and touches something outside the test machine that this project did not create.
4. The step costs money or publishes something outside this repository.
5. You tried two different ways and both failed. Say what you tried.
6. You are not sure what the owner wants, and a wrong guess costs more than an hour.

Before you stop, collect every open question, put them in one numbered list with a recommendation each, and do all work that does not depend on the answers.

## Rules that never bend

- **Never guess an API.** Find a call in the service's own schema or documentation for the installed version before you use it. Record a real answer as fixture. If documentation and answer differ, the answer wins; correct the service file.
- **The lab is a test environment during development** (D50, D51). On the Proxmox test machine you may create, change and wipe everything. Check the host's name before every destructive step. Touch nothing else in the owner's network. Everywhere else rule 3 above holds.
- **Never see a credential.** The owner types them into the app. Never ask for one in chat, print it, log it, put it in a fixture or commit it. If one appears, stop and tell the owner to revoke it.
- **Never claim something works that you did not run.** Report what you ran and what you could not test.
- **Never invent content.** No made-up services, numbers or names in what the owner will use. The clickable design of phase 1 with its sample data is kept under the Git tag `prototype`, nowhere else.
- **No corners cut.** A page that only shows data where the original also acts is unfinished. Track it in `docs/coverage/`.

## The owner's setup

`scripts/setup.sh` is the owner's own script with the project's needs added. Its user-level skills apply here like this:

- `house-ui` applies, except for `DESIGN.md` section 2.
- `human-copy` applies. German uses ss, "du" and Swiss formats: `docs/COPY.md` wins over the skill.
- Do not run `/site-kickoff`; it starts websites.
- `frontend-design`: no aesthetic risk. The direction is Hermes.
- `/impeccable critique` where `docs/PHASES.md` says so. Reject findings that contradict `DESIGN.md` and say so.
- The Playwright browser is how you see your own work. Use it after every visible change.

## Working habits

- Branch per phase, for example `phase-3-proxmox`, merged into `main` when the phase is done. Small commits in the imperative, under the owner's name only: no co-author line, no session link, no "generated with", also not in pull requests (D58). Push to `https://github.com/santiagotoro2023/let-there-be` at the end of each session and phase. **It is public**: before each push run the secret scan and follow `docs/OPEN-SOURCE.md`. Never force-push `main`.
- `pnpm check` before each commit. Never weaken a test to get it green.
- Exact versions, no `^` or `~`. A dependency that `docs/ARCHITECTURE.md` does not list needs: a licence that D07 allows, a release within the last year, and a line there with the reason. Otherwise ask.
- Comments say why. No commented-out code. No `TODO` in a finished phase.
- Update `docs/STATUS.md` at the end of every session and before the context gets full: done, not done, surprises, exact next step.
- Talk in plain sentences. Reports stay under 200 words plus pictures.

## Commands

Phase 1 creates these.

| Command | Does |
|---|---|
| `pnpm dev` | Web on `http://localhost:5173`, server on `http://localhost:8787`, with fakes |
| `pnpm check` | Prettier, ESLint, Stylelint, TypeScript, Vitest, name, licences |
| `pnpm e2e` | Playwright against fakes |
| `pnpm build` | Production build |
| `pnpm recipe test <id>` | Installs, uses, backs up, restores, updates and removes one app (from phase 5) |
| `scripts/check-references.sh` | Reference images present and unchanged |
| `scripts/preflight.sh` | This machine has what is needed |
