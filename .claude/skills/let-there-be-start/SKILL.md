---
name: let-there-be-start
description: First run of the Let There Be project. Checks the machine and the reference images, then asks the few open questions. Use when docs/STATUS.md says phase 0 is active, before any code is written.
---

# First run

Write no application code. Work through the steps in order.

## 1. Machine

Run `bash scripts/preflight.sh`. If something fails, show the exact line and the command that fixes it (`bash scripts/setup.sh` covers most).

Check that these are available: the skills `house-ui` and `human-copy`, `/impeccable`, `frontend-design`, and the Playwright browser tools. If one is missing, ask the owner to run `bash scripts/setup.sh` and restart Claude Code.

## 2. Reference images

Run `bash scripts/check-references.sh`.

- **All present:** open each of the six images with the Read tool, one after the other. Read `reference/INDEX.md`. Then write three to five sentences about what you see and what you take from it. This proves you looked.
- **Some missing or different:** name the missing files and what each shows, from `reference/INDEX.md`. Ask the owner to put them into `reference/` under exactly these names, or to paste them into the chat. **Wait.** Do not go on, do not work from the description, do not look for similar pictures on the web. If the owner gives new images on purpose, update `INDEX.md` and `SHA256SUMS`, and correct the lines in `DESIGN.md` that no longer fit.

## 3. Read

Read every file named in the table in `CLAUDE.md` completely, `docs/OWNER-WORDS.md` first. Note what is unclear, contradictory or missing. Fix contradictions you can settle from the owner's words; keep the rest for step 4.

## 4. Ask

The owner has answered many questions already. Do not ask anything `docs/DECISIONS.md` answers, and nothing marked OURS or PICK.

Ask in one numbered list, each with your recommendation:

1. The entries under "Still open" in `docs/DECISIONS.md` that phase 1 or 2 needs. At the time of writing: none.
2. Which mail address commits should show (`docs/OPEN-SOURCE.md`). Set it for this repository.
3. Whether `git push` works on this machine. If not, how to sign in to GitHub here.
4. Your own questions from step 3, at most five.

Write each answer into `docs/DECISIONS.md` and change every file it touches.

## 5. Begin

Summarise in at most 15 lines: what you will build in phase 1 and what the owner will get to see at its end. Do not wait for a yes. Commit (`Record answers from the first run`), set phase 1 active in `docs/STATUS.md`, and go on with `let-there-be-next`.
