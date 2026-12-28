# The name

The owner: "branding is Let There Be, in code and reference and the GitHub repo it will be let-there-be, and that needs to be consistent."

| Where | Exactly |
|---|---|
| Everything a person reads | **Let There Be** (three capitals, also inside a German sentence) |
| Repository, folders, packages, images, files, services | `let-there-be` |
| Where hyphens are not allowed (environment variables, SQL, Go and TypeScript names) | `LET_THERE_BE_...`, `let_there_be`, `letThereBe`, `LetThereBe` |

Never: `ltb`, `LTB`, `lettherebe`, "Let there be" as the product name, "LetThereBe" in a text, "the Let There Be app".

## Fixed names

| Thing | Name |
|---|---|
| GitHub repository | `let-there-be` |
| pnpm packages | `@let-there-be/web`, `server`, `shared`, `catalogue` |
| Container image and container | `let-there-be` |
| Program beside NGINX, VPN and Docker | `let-there-be-agent`, unit `let-there-be-agent.service`, called "agent" in the interface |
| Database file | `/data/let-there-be.db` |
| Environment | `LET_THERE_BE_ORIGIN`, `LET_THERE_BE_TRUSTED_PROXY`, `LET_THERE_BE_MASTER_KEY_FILE`, `LET_THERE_BE_BACKUP_DIR` |
| Session cookie | `__Host-let-there-be` |
| Request header | `X-Requested-With: let-there-be` |
| Proxmox | user `let-there-be@pve`, token `let-there-be@pve!app`, pool, tag and role prefix `let-there-be` |
| Docker labels | `let-there-be.app`, `let-there-be.recipe` |
| Files in NGINX | `let-there-be-<site>.conf`, `00-let-there-be-common.conf` |
| Things made for tests | `let-there-be-test-...` |
| Claude Code skills | `/let-there-be-start`, `-next`, `-check`, `-service` |

`packages/shared/src/brand.ts` holds both spellings once. Code takes them from there. `scripts/check-name.sh` looks for wrong spellings and runs in `pnpm check`.

## The words "Let there be ..."

The name is also a sentence. Used once in a while it is charming, used everywhere it is a tired joke. It appears in exactly three places, and only in English:

1. The last page of the wizard: "Let there be Jellyfin." with the name of the first app.
2. The title of the page that shows a finished installation, for 5 seconds, then "Jellyfin is ready."
3. The repository's README, first line.

In German the same places say it plainly ("Jellyfin ist bereit."). Do not translate the name or the sentence, and do not quote the Bible anywhere.
