#!/usr/bin/env bash
# Finds wrong spellings of the product name in tracked and new files. Exit 1 if any.
# The right spellings are in docs/NAMING.md.
set -euo pipefail
cd "$(dirname "$0")/.."

wrong='(^|[^[:alnum:]_])(ltb|LTB)([^[:alnum:]_]|$)|lettherebe|Let-There-Be|Let_There_Be|Let there Be|let There be|LET THERE BE'
if found="$(grep -rnE "$wrong" . \
    --include='*' -I \
    --exclude-dir={.git,node_modules,dist,coverage,.review,reference} \
    --exclude={NAMING.md,check-name.sh,pnpm-lock.yaml})"; then
  echo "Wrong spelling of the name, see docs/NAMING.md:"
  echo "$found"
  exit 1
fi
echo "Name is spelled the same everywhere."
