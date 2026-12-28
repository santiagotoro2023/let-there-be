#!/usr/bin/env bash
# Confirms that the six reference images are present and unchanged.
# Exit 0: all fine. Exit 1: something is missing or different.
set -euo pipefail

cd "$(dirname "$0")/../reference"
[[ -f SHA256SUMS ]] || { echo "reference/SHA256SUMS is missing. Restore it from git." >&2; exit 1; }

bad=0
while read -r sum name; do
  if [[ ! -f "$name" ]]; then
    echo "MISSING    reference/$name"
    bad=1
  elif [[ "$(sha256sum "$name" | cut -d' ' -f1)" != "$sum" ]]; then
    echo "DIFFERENT  reference/$name"
    bad=1
  else
    echo "ok         reference/$name"
  fi
done < SHA256SUMS

if (( bad )); then
  echo
  echo "Ask the owner for these images and wait. reference/INDEX.md says what each one shows."
  exit 1
fi
echo "All reference images are here. Open each one before designing."
