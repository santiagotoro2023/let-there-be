# Status

**Active phase:** 1 (design)

**Done:** phase 0. Machine check passed, all six reference images present and seen, all documents read, contradictions between them fixed (see Surprises).

**Not done:** everything in phase 1 of `docs/PHASES.md`, and the first push.

**Surprises:** contradictions found while reading, fixed on 29.12.2026:

- Column widths in `DESIGN.md` did not match Hermes or the screenshots (D56).
- AdGuard Home was needed in the wizard long before its recipe was planned (D57).
- Invited people could not skip the second factor, although only owner and admins must have one (D37).
- The helper's icon had two places. It is in the rail.
- Chat text size, unit of memory and two section numbers differed between files.

**Next step:** phase 1, point 1: workspace, linting, tests, commands, checks for name, licences and secrets, on the branch `phase-1-design`.

## Phase log

| Phase | Started | Finished | Notes |
|---|---|---|---|
| 0 | 29.12.2026 | 29.12.2026 | Not pushed yet, no GitHub sign-in on the build machine |
| 1 | 29.12.2026 | | |

## Waiting for the owner

Questions and steps only the owner can do, with the date and what they block.

- 29.12.2026: the first commit, already public, names Claude as author. Removing that needs one rewrite of `main`, which the rules forbid without the owner. Blocks nothing.
- 29.12.2026: sign in to GitHub on the build machine. Blocks every push.
