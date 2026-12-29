# Open source

The owner wants it "completely open source" (D06). **The repository is public from the first commit.** Whatever is pushed can be read by everyone and cannot really be taken back.

## In every commit

- No address, host name, domain, name or photo from the owner's network or life. Examples use `example.com`, `.test` and `10.0.0.0/24`.
- No credential, not even an expired one. A secret scanner (gitleaks, from its official Docker image, pinned) runs before each push and in CI.
- Code, comments, commits and technical documents in English.
- Everything taken from others is in `THIRD-PARTY-LICENSES` with its full licence text, and in `docs/THIRD-PARTY.md`.

## Files for people from outside, ready at `v1.0.0`

`README.md` (what it is in three sentences, one real picture, the one install line, what it cannot do yet), `LICENSE`, `CONTRIBUTING.md` (set up in ten minutes, how to add a recipe, how to add a connector), `SECURITY.md` in the root (how to report a hole privately; the technical one stays in `docs/`), `CHANGELOG.md`, templates for issues and pull requests, a documentation site built from `docs/user/` in English and German.

Adding a recipe must be possible for somebody who does not write code. Try it: follow your own guide word by word.

## Never in the repository

- **The reference screenshots** (`reference/*.png`). They show another product and part of a private chat. `.gitignore` keeps them out; a check in `pnpm check` and in CI fails if one is staged.
- `docs/STATUS.md` may name the test machine's size, never its address or host name. Those stand in `.testlab.env`, which is ignored.
- Screenshots in reports go to `.review/`, which is ignored. Pictures for the README are made with sample data.
- The author address of commits is public. The owner chose GitHub's private address (`<id>+<user>@users.noreply.github.com`, D58). It is set with `git config user.email` in this repository only, so set it again in a new clone.

## Before the first release

1. `gitleaks` over the whole history.
2. The licence is MIT (D07). `LICENSE` holds its text from the first commit. All dependencies fit it: a script checks `pnpm licenses list` in `pnpm check` against the allowed list in D07 and fails on anything else. Three exceptions, listed by name in the script, used only as unchanged packages and never copied into our code: noVNC (MPL-2.0), axe-core (MPL-2.0, only for tests), and libvips, the library inside sharp (LGPL-3.0). Since D59 also four tools that only build and check: lightningcss with its binaries, argparse and caniuse-lite. The script fails if one of these, or axe-core, becomes part of what is shipped.
3. Trademarks: logos of the apps are shown to name them, nothing suggests that those projects are partners. The README says so.
4. The name: tell the owner that domains and trademarks for "Let There Be" have not been checked.
