#!/usr/bin/env bash
# setup.sh - prepare a Debian 13 machine to build Let There Be with Claude Code.
#
#   bash scripts/setup.sh             install or update everything
#   bash scripts/setup.sh --extras    also install the optional tools
#   bash scripts/setup.sh --dry-run   print what would happen, change nothing
#
# Run it as your normal user. It calls sudo for apt and Docker. Safe to run again.
# Afterwards: log out and in once, then bash scripts/preflight.sh

set -euo pipefail

EXTRAS=0
DRY=0
for arg in "$@"; do
  case "$arg" in
    --extras)  EXTRAS=1 ;;
    --dry-run) DRY=1 ;;
    -h|--help) sed -n '2,9s/^# \{0,1\}//p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg (try --help)" >&2; exit 2 ;;
  esac
done

# Keep these two in step with docs/ARCHITECTURE.md.
NODE_VERSION=26.15.1
PNPM_VERSION=12.31.0

CLAUDE_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
STAMP="$(date +%Y%m%d-%H%M%S)"
FAILED=()
ORIG_PATH="$PATH"
export PATH="$HOME/.local/bin:$PATH"

say()  { printf '\n== %s\n' "$*"; }
ok()   { printf '   ok    %s\n' "$*"; }
fail() { printf '   FAIL  %s\n' "$*" >&2; FAILED+=("$*"); }
die()  { printf 'Error: %s\n' "$*" >&2; exit 1; }
last_line() { grep -v "^[[:space:]]*$" "$TMP/log" | tail -n1 || true; }
have() { command -v "$1" >/dev/null 2>&1; }
run()  { if (( DRY )); then printf '   would run: %s\n' "$*"; else "$@"; fi; }

(( EUID != 0 )) || die "run this as your normal user, not root. Claude Code installs into your home folder."
have apt-get || die "this script needs apt (Debian or a Debian-based distro)."

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# --- 1. System packages -------------------------------------------------------

say "System packages"
PKGS=()
have git      || PKGS+=(git)
have curl     || PKGS+=(curl ca-certificates)
have xz       || PKGS+=(xz-utils)
have rg       || PKGS+=(ripgrep)
have chromium || PKGS+=(chromium)
have openssl  || PKGS+=(openssl)
have jq       || PKGS+=(jq)
have gh       || PKGS+=(gh)
have shellcheck || PKGS+=(shellcheck)
if (( ${#PKGS[@]} )); then
  (( DRY )) || have sudo || die "sudo is missing. As root, run: apt-get install ${PKGS[*]}"
  run sudo apt-get update -qq
  run sudo apt-get install -y --no-install-recommends "${PKGS[@]}"
fi
(( DRY )) || ok "git, curl, ripgrep, chromium, openssl, jq, gh, shellcheck"

# The project needs exactly one Node version. Debian's is older, so the official
# build goes into ~/.local without touching an apt version.
say "Node.js $NODE_VERSION"
if have node && [[ "$(node -v)" == "v$NODE_VERSION" ]]; then
  ok "already there"
else
  case "$(uname -m)" in
    x86_64)  arch=x64 ;;
    aarch64) arch=arm64 ;;
    *) die "no official Node build for $(uname -m)." ;;
  esac
  base="https://nodejs.org/dist/v$NODE_VERSION"
  tarball="node-v$NODE_VERSION-linux-$arch.tar.xz"
  node_dir="$HOME/.local/share/node-$NODE_VERSION"
  if (( DRY )); then echo "   would download $base/$tarball to $node_dir"
  else
    curl -fsSL "$base/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt"
    curl -fsSL "$base/$tarball" -o "$TMP/$tarball"
    (cd "$TMP" && grep " $tarball\$" SHASUMS256.txt | sha256sum -c --quiet -) || die "Node checksum mismatch."
    rm -rf "$node_dir"
    mkdir -p "$node_dir" "$HOME/.local/bin"
    tar -xJf "$TMP/$tarball" -C "$node_dir" --strip-components=1
    for b in node npm npx; do ln -sfn "$node_dir/bin/$b" "$HOME/.local/bin/$b"; done
    hash -r
    ok "node $(node -v)"
  fi
fi

say "pnpm $PNPM_VERSION"
if have pnpm && [[ "$(pnpm --version 2>/dev/null)" == "$PNPM_VERSION" ]]; then
  ok "already there"
elif (( DRY )); then
  echo "   would run: npm install -g pnpm@$PNPM_VERSION into ~/.local"
elif npm install -g --prefix "$HOME/.local" --silent "pnpm@$PNPM_VERSION"; then
  ok "pnpm $(pnpm --version)"
else
  fail "pnpm $PNPM_VERSION"
fi

# Docker runs the test services, the agent's build and, later, Let There Be itself.
say "Docker"
if have docker && docker compose version >/dev/null 2>&1; then
  ok "already installed"
elif [[ "$(. /etc/os-release && echo "${ID:-}")" != debian ]]; then
  fail "Docker: this part is for Debian. Follow https://docs.docker.com/engine/install/ and run this again"
elif (( DRY )); then
  echo "   would add Docker's apt repository and install docker-ce with the compose plugin"
else
  codename="$(. /etc/os-release && echo "$VERSION_CODENAME")"
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  printf 'Types: deb\nURIs: https://download.docker.com/linux/debian\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' \
    "$codename" "$(dpkg --print-architecture)" | sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null
  sudo apt-get update -qq
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  ok "$(docker --version)"
fi
RELOGIN=0
if ! id -nG "$(id -un)" | tr ' ' '\n' | grep -qx docker; then
  # Members of this group can become root here. Fine on a machine made only for this.
  run sudo usermod -aG docker "$(id -un)"
  RELOGIN=1
fi

# --- 2. Claude Code -----------------------------------------------------------

say "Claude Code"
if have claude; then
  ok "already installed ($(claude --version 2>/dev/null | head -n1))"
elif (( DRY )); then
  echo "   would run: the official installer from https://claude.ai/install.sh"
else
  curl -fsSL https://claude.ai/install.sh -o "$TMP/install.sh"
  bash "$TMP/install.sh"
  hash -r
  have claude || die "claude is not on PATH after installing. Open a new terminal and run this again."
  ok "$(claude --version | head -n1)"
fi

# Debian adds ~/.local/bin to PATH only at login, and only if it already exists.
if [[ ":$ORIG_PATH:" != *":$HOME/.local/bin:"* ]] && ! grep -qs '\.local/bin' "$HOME/.bashrc"; then
  if (( DRY )); then echo "   would add ~/.local/bin to PATH in ~/.bashrc"
  else
    # shellcheck disable=SC2016
    printf '\n%s\n' 'export PATH="$HOME/.local/bin:$PATH"' >> "$HOME/.bashrc"
    ok "added ~/.local/bin to PATH in ~/.bashrc"
  fi
fi

# --- 3. Plugins ---------------------------------------------------------------

marketplace() {
  if (( DRY )); then echo "   would add marketplace: $1"; return; fi
  if claude plugin marketplace add "$1" </dev/null >"$TMP/log" 2>&1; then ok "marketplace $1"
  else fail "marketplace $1: $(last_line)"; fi
}
plugin() {
  if (( DRY )); then echo "   would install plugin: $1"; return; fi
  if claude plugin install "$1" --scope user </dev/null >"$TMP/log" 2>&1; then ok "$1"
  else fail "plugin $1: $(last_line)"; fi
}

say "Plugins"
marketplace anthropics/claude-plugins-official
marketplace pbakaus/impeccable
marketplace blader/humanizer
plugin frontend-design@claude-plugins-official   # design direction before coding
plugin impeccable@impeccable                     # detector on every UI edit, critique, polish
plugin humanizer@humanizer                       # edits English prose
if (( EXTRAS )); then
  plugin context7@claude-plugins-official        # current library docs, needs a login via /mcp
  plugin code-simplifier@claude-plugins-official
  plugin security-guidance@claude-plugins-official
  plugin typescript-lsp@claude-plugins-official
  run npm install -g --prefix "$HOME/.local" --silent typescript typescript-language-server \
    || fail "npm: typescript-language-server"
fi

# --- 4. Browser, so Claude can look at its own pages ---------------------------

say "Playwright MCP"
CHROMIUM="$(command -v chromium || echo /usr/bin/chromium)"
if (( DRY )); then
  echo "   would add MCP server: playwright (headless, $CHROMIUM)"
elif claude mcp get playwright </dev/null >/dev/null 2>&1; then
  ok "already configured"
elif claude mcp add --scope user playwright -- npx -y @playwright/mcp@latest \
       --headless --isolated --executable-path "$CHROMIUM" </dev/null >"$TMP/log" 2>&1; then
  ok "playwright, using $CHROMIUM"
else
  fail "playwright MCP: $(last_line)"
fi

# --- 5. Skills from GitHub ------------------------------------------------------

# Replaces a skill folder. A version that differs is kept outside skills/, so
# Claude does not load the old copy as well.
place_skill() {
  local src="$1" name="$2" dest="$CLAUDE_DIR/skills/$2"
  if [[ -e "$dest" ]]; then
    if diff -rq "$src" "$dest" >/dev/null 2>&1; then ok "$name (unchanged)"; return; fi
    mkdir -p "$CLAUDE_DIR/skills-backup/$STAMP"
    mv "$dest" "$CLAUDE_DIR/skills-backup/$STAMP/$name"
    echo "   old $name saved in $CLAUDE_DIR/skills-backup/$STAMP"
  fi
  mkdir -p "$CLAUDE_DIR/skills"
  cp -R "$src" "$dest"
  ok "$name"
}
github_skills() {
  local repo="$1"; shift
  local dir="$TMP/${repo//\//_}" s
  if (( DRY )); then echo "   would copy from $repo: $*"; return; fi
  if [[ ! -d "$dir" ]] && ! git clone -q --depth 1 "https://github.com/$repo" "$dir" 2>"$TMP/log"; then
    fail "clone $repo: $(last_line)"; return
  fi
  for s in "$@"; do
    if [[ -f "$dir/skills/$s/SKILL.md" ]]; then place_skill "$dir/skills/$s" "$s"
    else fail "skill $s no longer exists in $repo"; fi
  done
}

say "Skills from GitHub"
github_skills vercel-labs/agent-skills web-design-guidelines
github_skills emilkowalski/skills ui-research break-ui fix-layout-shift mobile-native
if (( EXTRAS )); then
  github_skills vercel-labs/agent-skills react-best-practices
  github_skills emilkowalski/skills improve-animations
fi

# --- 6. Your own skills and rules ------------------------------------------------

say "Your own skills"
OWN="$TMP/own"
mkdir -p "$OWN"/{house-ui,human-copy,site-kickoff}

cat > "$OWN/house-ui/SKILL.md" <<'EOF'
---
name: house-ui
description: House rules for any website, landing page, web app, dashboard or component. Use before designing, building, restyling or reviewing web UI, together with frontend-design or impeccable. These rules win when they disagree.
---

# House UI

The goal is a site that looks like a competent studio built it for this one client: conventional structure, specific content, careful details. Familiar beats clever. Visitors should never have to learn the layout.

## Who decides

1. What the user says in the chat
2. `DESIGN.md`, `PRODUCT.md` and existing code in the project
3. This skill
4. `frontend-design`, `impeccable`, `web-design-guidelines`

`frontend-design` may ask for an aesthetic risk. Skip it unless the user wants one. Use that skill for its planning step and its list of overused looks.

## Before writing code

- Read the project's tokens, components and references. Reuse what exists.
- No references yet? Ask for two or three sites the user likes, or run `ui-research`. Take structure, density and type scale from them. Never copy logos, text, images or a distinctive brand look.
- Write down the tokens: 1 accent colour, a neutral ramp, 1 or 2 typefaces, 5 or 6 type sizes, a 4px spacing scale, 1 or 2 radii. Get a yes before building pages.
- Get the real content. Mark anything missing as `TODO: opening hours` in the page and list the gaps for the user.

## Layout

- Put things where people expect them: logo top left, navigation in the header, contact and legal links in the footer.
- Give each section the layout its content needs. Prices go in a table, steps in a numbered list, a team in photos with names, one strong point in a paragraph.
- Left-align by default. Body text is 16 to 18px with lines of 60 to 75 characters.
- Vary section height and density with the content. Equal padding around everything looks generated.
- Separate things with space first, then a line, then a background. Use a card only for an item people can open, select or move.

## Looks that give it away

Leave these out unless the brief asks for them:

- purple or blue gradients, gradient text, glows, blurred blobs, glass panels, grid or noise backgrounds
- cream page with a high-contrast serif and a terracotta accent
- near-black page with one neon accent
- small uppercase or monospace label above headings, pill badge above the hero
- one word of the headline in italics or in colour
- centred hero with two buttons, followed by three equal cards with icons
- icon in a tinted rounded square, emoji as icons
- cards inside cards, coloured stripe on the left edge of a card
- 01 / 02 / 03 on things that have no order
- rows of big statistics, logo strips or testimonials that nobody supplied
- an arrow after every link, text joined with middle dots
- fade-in on scroll, hover lift or scale on everything
- untouched shadcn/ui or Tailwind defaults

Swapping one item for another on this list does not fix the page. Go back to the content and ask what it needs.

## Motion

Animate only in answer to something the user did, or to show where something went. 120 to 200ms, `transform` and `opacity`. Respect `prefers-reduced-motion`.

## Code

- Semantic HTML: real `button`, `a`, `label`, `nav`, `main`, one `h1`, headings in order.
- Tokens as CSS variables or theme values. No stray hex codes or one-off pixel sizes.
- Pick the smallest stack that does the job. A five-page site does not need a client-side framework.
- Comments explain why. Delete ones that repeat the code.
- No dead links, unused dependencies, placeholder files or leftover starter content.

## Before saying it is done

1. Open every page with the Playwright browser at 375, 768 and 1440px. Look at the screenshots. Check there is no horizontal scroll and the console is clean.
2. Tab through the page. Focus must be visible, contrast at least 4.5:1 for body text.
3. Check hover, focus, disabled, loading, empty and error states. Use `break-ui` for long names and missing data.
4. Go through the list above and fix hits by removing things.
5. Check title, description, Open Graph image, favicon, `lang` attribute and 404 page.
6. Run `human-copy` over all visible text.
7. Report what you checked, what is still `TODO`, and anything you could not test.
EOF

cat > "$OWN/human-copy/SKILL.md" <<'EOF'
---
name: human-copy
description: Write or edit website and interface text in English or German so it is specific, plain and sounds like a person. Use for headlines, page copy, buttons, forms, error messages, empty states, meta descriptions, and for German text (Webtexte, Texte umschreiben, natuerlicher klingen).
---

# Human copy

People believe text that contains facts only this business could write. Style fixes cannot rescue text with nothing in it, so get the facts first.

## Get facts

Look in `PRODUCT.md`, existing pages and what the user said. If a page still has nothing specific, ask up to five short questions: who buys this, what they ask first, what it costs, how long it takes, what the business does not do. Ask for an email or message the owner wrote and match its tone.

Never invent numbers, customers, quotes, awards, years or guarantees. Write `TODO:` and tell the user what is missing.

## Write

- First line: what this is and who it is for. A visitor should be able to repeat it.
- One idea per paragraph. Stop when the point is made.
- Prefer the noun and the number. "Reply within one working day" beats "fast support".
- Let sentence length follow the thought. Short ones are fine. A row of short ones is a tic.
- Read it as if saying it to a customer across a counter. Rewrite whatever you would not say.
- Do not add typos, slang or fake anecdotes to seem human.

## Cut in both languages

- "not just X, but Y" and "It's not X. It's Y."
- three adjectives or three benefits by reflex
- closing lines that repeat the section
- questions the text then answers itself
- dashes used as a pause, more than one exclamation mark per page
- headings in the form "Topic: clever remark"
- a bold label at the start of every bullet

## English

- Use contractions, active verbs, sentence case in headings and buttons.
- Drop: seamless, effortless, elevate, unlock, empower, leverage, robust, cutting-edge, game-changer, transform, journey, tailored, "in today's world", "whether you're X or Y", "look no further".
- For longer prose, finish with the `humanizer` skill. It is written for English only.

| Before | After |
|---|---|
| Elevate your workspace with our seamless IT solutions. | We look after the computers, network and backups of small offices. |
| Get started on your journey today | Book a call |

## German

- Write German from the facts. Do not translate the English version sentence by sentence.
- Choose Sie or du once, following the existing site, and keep it everywhere, including buttons and error messages. Ask if it is unclear.
- Standard spelling with ä, ö, ü and ß. If the existing text uses ss instead of ß, follow it.
- Verbs instead of noun chains: "Wir prüfen Ihre Anlage", not "Die Durchführung der Überprüfung Ihrer Anlage".
- Sentence case in headings. No English-style capitals, no English word where a normal German one exists.
- Quotation marks „so“. Numbers and dates in German format: 1.250,00 €, 28.12.2026, unless the project uses another.
- Drop: maßgeschneidert, ganzheitlich, nahtlos, innovativ, zukunftssicher, auf das nächste Level, "in der heutigen digitalen Welt", "Ihr zuverlässiger Partner für", "Lassen Sie uns gemeinsam", "Entdecken Sie", "Tauchen Sie ein", "Egal ob X oder Y", "nicht nur X, sondern auch Y".

| Vorher | Nachher |
|---|---|
| Entdecken Sie unsere maßgeschneiderten Lösungen für Ihr Zuhause. | Wir bauen Küchen und Einbauschränke, vom Aufmaß bis zur Montage. |
| Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut. | Die Datei ist größer als 10 MB. Wählen Sie eine kleinere. |

## Interface text

- Buttons say what happens: "Save changes", "Termin buchen". The confirmation uses the same verb.
- Errors say what went wrong and what to do next. No apology.
- Empty states say what will appear here and offer the first action.
- Form labels stay visible. A placeholder is an example, never the label.

## Last check

Replace the company name with a competitor's. Any sentence that still works is too general: add a fact or delete it.
EOF

cat > "$OWN/site-kickoff/SKILL.md" <<'EOF'
---
name: site-kickoff
description: Start a new website or web app from an empty or early project, from brief to one finished page.
disable-model-invocation: true
argument-hint: <what the site is and who it is for>
---

# Site kickoff

Brief from the user: $ARGUMENTS

Work through these steps in order. Stop where it says stop. Load `house-ui` first.

1. **Brief.** Read what is in the folder. Ask in one message for whatever is missing: what the site is for, who visits and what they want to do, language (English, German or both), Sie or du, pages, real texts and photos, two or three reference sites, hosting. Skip anything already answered.
2. **`PRODUCT.md`.** Save the answers: audience, main task per page, facts, tone, constraints, open questions. If `/impeccable init` already wrote one, extend it.
3. **References.** Open the reference sites in the Playwright browser. Note type sizes, line length, spacing, navigation and section order. Say which conventions they share.
4. **Copy.** Write the text of the most important page with `human-copy`, before any layout.
5. **`DESIGN.md`.** Colours with hex values, typefaces, type sizes, spacing, radii, layout of the first page in a few sentences, and what this site avoids. Suggest a stack with one sentence of reasoning.

**Stop.** Show the copy and the design plan. Wait for a yes.

6. **One page.** Build it completely: responsive, all states, real content. Run the "Before saying it is done" list in `house-ui`.
7. **Review.** Run `/impeccable critique` on the page and fix what is worth fixing within `house-ui`.

**Stop.** Show screenshots at 375 and 1440px. Build the other pages from these components once the user agrees.
EOF

cat > "$TMP/web-ui.md" <<'EOF'
---
paths:
  - "**/*.{html,css,scss,jsx,tsx,vue,svelte,astro}"
---

# Web UI files

- Load the `house-ui` skill before changing how something looks, and `human-copy` before writing visible text.
- If design skills disagree, follow: the user, then the project's `DESIGN.md`, then `house-ui`, then the rest.
- After a visible change, look at it in the Playwright browser on a phone and a desktop width before calling it done.
EOF

if (( DRY )); then
  echo "   would write: house-ui, human-copy, site-kickoff, rules/web-ui.md"
else
  for s in house-ui human-copy site-kickoff; do place_skill "$OWN/$s" "$s"; done
  rule="$CLAUDE_DIR/rules/web-ui.md"
  mkdir -p "$CLAUDE_DIR/rules"
  if [[ -f "$rule" ]] && ! cmp -s "$TMP/web-ui.md" "$rule"; then
    mkdir -p "$CLAUDE_DIR/skills-backup/$STAMP"
    cp "$rule" "$CLAUDE_DIR/skills-backup/$STAMP/web-ui.md"
  fi
  cp "$TMP/web-ui.md" "$rule"
  ok "rules/web-ui.md"
fi

# --- Done ---------------------------------------------------------------------

say "Done"
if (( ${#FAILED[@]} )); then
  echo "These steps failed. Run the script again once the cause is fixed:"
  printf '   - %s\n' "${FAILED[@]}"
  exit 1
fi
if (( RELOGIN && ! DRY )); then
  echo "Log out and in once, so that Docker works without sudo. Then:"
fi
cat <<'EOF'

   bash scripts/preflight.sh     checks this machine
   claude                        starts Claude Code in this folder
   /let-there-be-start           begins the project

If "claude" is not found, open a new terminal first.
EOF
