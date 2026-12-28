---
name: let-there-be-next
description: Continue the Let There Be project where the last session stopped, following docs/STATUS.md and docs/PHASES.md. Use at the start of every session after phase 0.
---

# Continue

1. Read `docs/STATUS.md`. Phase 0 active? Use `let-there-be-start` instead. Waiting for the owner's yes after phase 1? Show the designs again if asked, and work only on their remarks.
2. Read the active phase in `docs/PHASES.md`, everything under its "Read first", and `docs/UX.md` if you will touch a page.
3. Run `git status` and `pnpm check`. If the last session left something broken, fix that first and say so.
4. Say in three sentences where we are and what you do now. Then work.
5. Small commits. `let-there-be-check` after each page. Keep `docs/STATUS.md` current after each finished piece, not only at the end.
6. When a phase is done, do the seven points "At the end of each phase" and go on with the next. Exception: after phase 1, stop and wait.
7. When to stop otherwise: the list in `CLAUDE.md`. Before you stop, do everything that does not depend on the answer.

If the context gets long: finish the current step, bring `docs/STATUS.md` to a state from which a new session could go on without asking, commit, push, and go on. If you cannot go on well, tell the owner to start a new session with `/let-there-be-next`.
