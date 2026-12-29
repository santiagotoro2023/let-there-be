#!/usr/bin/env bash
# Finds files that must never be in this public repository (docs/OPEN-SOURCE.md). Exit 1 if any.
set -euo pipefail
cd "$(dirname "$0")/.."

bad="$(git ls-files --cached | grep -E '^reference/.*\.png$|^\.review/|(^|/)\.testlab\.env$|(^|/)\.env($|\.)|\.(pem|key)$' | grep -v '\.env\.example$' || true)"
if [[ -n "$bad" ]]; then
  echo "These files must not be committed, see docs/OPEN-SOURCE.md:"
  echo "$bad"
  exit 1
fi
echo "No forbidden files in git."
