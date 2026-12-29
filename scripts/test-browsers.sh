#!/usr/bin/env bash
# The browser tests in Firefox and WebKit, the engine of Safari, at the end of each phase
# (docs/TESTING.md). In Playwright's own container, because WebKit needs libraries that Debian does
# not have. Arguments go to Playwright: scripts/test-browsers.sh shell.spec --project=webkit
set -euo pipefail
cd "$(dirname "$0")/.."

version="$(node -p 'require("@playwright/test/package.json").version')"
docker run --rm --init --ipc=host --network none --user "$(id -u):$(id -g)" \
  --env HOME=/tmp --env OTHER_BROWSERS=1 --volume "$PWD:$PWD" --workdir "$PWD" \
  "mcr.microsoft.com/playwright:v$version-noble" node_modules/.bin/playwright test "$@"
