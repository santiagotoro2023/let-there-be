# Security rules and their tests

Every rule of `docs/SECURITY.md`, by section, with the test that would notice if it broke. Paths without a folder are in `apps/server/src/http/`. A rule about something that does not exist yet names the phase that brings it, and that phase is not done without the test.

| Section | Rule | Test |
|---|---|---|
| 2 | Zones, trusted proxy, wrong proxy settings fail towards Internet | `core/core.test.ts`, `bridge.test.ts` |
| 2 | Public ranges only by an owner, nobody shuts themselves out | `networks.test.ts` |
| 2 | Internet off by default; opening needs every check | `session.test.ts`, `networks.test.ts` |
| 2 | From the internet: second factor always, 12 hours, owner only with a passkey, administration and level 3 off until switched on | `session.test.ts` |
| 2 | Port 8443 never answers the internet | `session.test.ts` |
| 2 | Consoles from the internet | Phase 3, with the first console |
| 3 | Passwords, common ones refused, Argon2id | `core/core.test.ts` |
| 3 | Second factors, recovery codes, passkeys, several of them | `factors.test.ts` |
| 3 | Wrong attempts, unknown names look the same | `attempts.test.ts` |
| 3 | Invitations, setup code, way back in | `people.test.ts`, `factors.test.ts`, `start.test.ts` |
| 3 | Single sign-on | `sso.test.ts`, and against the real Keycloak `pnpm test:real` |
| 4 | Every route and every built-in role, no session, rights just removed | `routes.test.ts` |
| 4 | Rights from role, group and grant, "never", single things | `core/rights.test.ts` |
| 4 | Nobody gives what they do not have, owners never run out | `people.test.ts` |
| 4 | A guest learns nothing about a hidden app: lists, counts, alerts, log, errors, events | `apps.test.ts`, `live.test.ts` |
| 4 | Own or shared account in an app | Phase 5, with Paperless-ngx |
| 5 | Token, cookie, ends, new sign-in after ten minutes | `session.test.ts` |
| 5 | Origin and header on every write | `app.test.ts` |
| 5 | WebSockets check the origin | Phase 3, with the first console |
| 6 | Vault, master key, new master key | `core/core.test.ts`, `core/keys.test.ts`, `config.test.ts` |
| 6 | No credential in the bytes of the database or of a backup | `core/keys.test.ts`, `core/backup.test.ts` |
| 6 | No credential in the log, in errors or in the browser | `log.test.ts`, `core/keys.test.ts`, `sso.test.ts` |
| 6 | The connection test says if a credential can do too much | Phase 3, with the first connector |
| 7 | Levels, typed name, token for one person, action and object, once, two minutes | `confirm.test.ts` |
| 7 | Several things at once, protected things, NGINX changes | Phases 3 and 4, with the first such action |
| 7 | Activity log: complete, unchangeable, a year | `activity.test.ts` |
| 8 | Addresses, redirects, certificates, size of answers | `core/http.test.ts` |
| 8 | Links and frames | `apps/web/src/app/links.test.ts`, `apps.test.ts` |
| 8 | Markdown, files, PDF | Phase 5, with the first app that has them |
| 9 | Headers, `frame-src` per person | `app.test.ts`, `apps.test.ts` |
| 9 | Uploads | `uploads.test.ts` |
| 10 | Add-ons | With the first add-on |
| 11 | The helper confirms nothing by itself | Phase 6 |
| 12 | Host tokens, agent, firewall of app VMs, recipes | Phases 3 to 5 |
| 13 | Known weaknesses in dependencies, credentials in the repository | `.github/workflows/ci.yml` |
| 13 | A release without the right signature is refused | `scripts/test-deploy.sh`. That a right one is accepted waits for the first release |
| 14 | Backup, its age, restore | `core/backup.test.ts`, `scripts/test-deploy.sh` |
