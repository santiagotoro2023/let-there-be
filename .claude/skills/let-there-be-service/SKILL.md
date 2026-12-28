---
name: let-there-be-service
description: Add another self-hosted app to Let There Be, from research over recipe to finished pages.
argument-hint: <app name>
---

# Add an app

App: $ARGUMENTS

1. **Research.** The project's own installation guide, API documentation or schema for the newest stable version. No blog posts as proof. Is the project alive? Which licence? Does it need special hardware? Write the answers into its file in `packages/catalogue/apps/<id>/`.
2. **Recipe** (`docs/RECIPES.md`) and `pnpm recipe test <id>` until everything passes. From here on people can install it.
3. **Service file** `docs/services/<id>.md` with the headings of `paperless.md`: installing, connection, smallest rights, calls, pages, traps, done when. Say what the credential could do in the wrong hands.
4. **Coverage list** `docs/coverage/<id>.md` from the real interface. Basic or full connector? A basic one if everything fits the shared page types, otherwise full. No API? The bridge list in `docs/CONNECTORS.md`.
5. **Page plan:** the six lines from `docs/UX.md` section 3 for each page. Category and icon from `docs/CATALOGUE.md`.
6. **Build:** connector with `setup()` and contract tests, reading, acting, settings of the app, widgets, search, rights, alerts, a tour of at most three steps.
7. **Check** with `let-there-be-check`. Then open the new page beside the Paperless pages: both must look as if built on the same day.
8. Logo, source and licence in `docs/THIRD-PARTY.md`. Entry in the changelog.

No change outside the app's own folders except one line in each registry. If you need more, the connector contract is wrong: fix the contract, for all apps.

Go ahead without waiting, as `CLAUDE.md` says.
