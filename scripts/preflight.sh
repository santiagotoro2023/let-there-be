#!/usr/bin/env bash
# Checks this machine. Changes nothing. Exit 1 if something needed is missing.
set -uo pipefail
export PATH="$HOME/.local/bin:$PATH"

bad=0
ok()   { printf '  ok       %s\n' "$*"; }
miss() { printf '  MISSING  %s\n' "$*"; bad=1; }
note() { printf '  note     %s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

echo "Tools"
if have node; then
  major="$(node -p 'process.versions.node.split(".")[0]')"
  if (( major == 26 )); then ok "node $(node -v)"
  else miss "Node.js 26 (found $(node -v)). Run scripts/setup.sh"; fi
else miss "Node.js 26. Run scripts/setup.sh"; fi
if have pnpm; then
  v="$(pnpm --version 2>/dev/null)"
  if [[ "$v" == 12.* ]]; then ok "pnpm $v"; else miss "pnpm 12 (found $v). Run scripts/setup.sh"; fi
else miss "pnpm 12. Run scripts/setup.sh"; fi
for t in git curl rg openssl jq gh shellcheck; do if have "$t"; then ok "$t"; else miss "$t"; fi; done
if have chromium; then ok "chromium"; else miss "chromium. Run scripts/setup.sh"; fi

echo "Docker"
if have docker; then
  if docker compose version >/dev/null 2>&1; then ok "docker compose $(docker compose version --short)"
  else miss "the Docker Compose plugin. Run scripts/setup.sh"; fi
  if docker info >/dev/null 2>&1; then ok "docker runs without sudo"
  else miss "access to Docker. Is it running? Did you log out and in after the installation?"; fi
else miss "docker. Run scripts/setup.sh"; fi

echo "Claude Code"
dir="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
if have claude; then ok "claude"; else miss "claude. Run scripts/setup.sh"; fi
for s in house-ui human-copy web-design-guidelines break-ui fix-layout-shift mobile-native ui-research; do
  if [[ -f "$dir/skills/$s/SKILL.md" ]]; then ok "skill $s"; else miss "skill $s. Run scripts/setup.sh"; fi
done

echo "Machine"
free_kb="$(df -Pk . | awk 'NR==2 {print $4}')"
if (( free_kb > 30*1024*1024 )); then ok "$(( free_kb / 1024 / 1024 )) GB free"
else miss "30 GB free disk space (found $(( free_kb / 1024 / 1024 )) GB)"; fi
mem_kb="$(awk '/MemTotal/ {print $2}' /proc/meminfo)"
if (( mem_kb > 15*1024*1024 )); then ok "$(( mem_kb / 1024 / 1024 )) GB memory"
elif (( mem_kb > 7*1024*1024 )); then note "less than 16 GB memory: test one large app at a time"
else miss "8 GB memory (found $(( mem_kb / 1024 / 1024 )) GB)"; fi
if [[ -e /dev/kvm ]]; then ok "can run virtual machines (Proxmox tests possible here)"
else note "no /dev/kvm: Proxmox can only be tested on the test machine, see docs/TESTLAB.md"; fi
if git remote get-url origin >/dev/null 2>&1; then ok "git remote $(git remote get-url origin | sed 's#//[^@/]*@#//#')"
else note "no git remote yet"; fi

echo
if (( bad )); then echo "Not ready. Fix the lines marked MISSING."; exit 1; fi
echo "Ready."
