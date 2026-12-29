# Status

**Active phase:** 1 (design)

**Done:** phase 0. Machine check passed, all six reference images present and seen, all documents read, contradictions between them fixed (see Surprises).

Phase 1, point 1 (workspace and checks) and point 2 (tokens, fonts, licence file, contrast test).

**Not done:** phase 1 from point 3 on, `pnpm e2e` (no tests yet, they start with the shell), and the first push.

**Surprises:** contradictions found while reading, fixed on 29.12.2026:

- Column widths in `DESIGN.md` did not match Hermes or the screenshots (D56).
- AdGuard Home was needed in the wizard long before its recipe was planned (D57).
- Invited people could not skip the second factor, although only owner and admins must have one (D37).
- The helper's icon had two places. It is in the rail.
- The contrast test corrected the blue link colour, the hover of the accent button and the selected card with bright accents. White uploads are held back behind the rail (`DESIGN.md` sections 3 and 9).
- Chat text size, unit of memory and two section numbers differed between files.

**Next step:** phase 1, point 3: artwork (`DESIGN.md` section 9) and three logo candidates, on the branch `phase-1-design`.

## Phase log

| Phase | Started | Finished | Notes |
|---|---|---|---|
| 0 | 29.12.2026 | 29.12.2026 | Not pushed yet, no GitHub sign-in on the build machine |
| 1 | 29.12.2026 | | |

## Waiting for the owner

Questions and steps only the owner can do, with the date and what they block.

- 29.12.2026: sign in to GitHub on the build machine. Blocks every push.
