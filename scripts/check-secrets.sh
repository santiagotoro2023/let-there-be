#!/usr/bin/env bash
# Searches the whole history and the uncommitted changes for credentials. Run before each push.
set -euo pipefail
cd "$(dirname "$0")/.."

image='ghcr.io/gitleaks/gitleaks:v8.30.1'
scan() { docker run --rm --network none --user "$(id -u):$(id -g)" -v "$PWD:/repo:ro" -w /repo "$image" "$@" --redact --no-banner; }
scan git /repo
scan git /repo --pre-commit
