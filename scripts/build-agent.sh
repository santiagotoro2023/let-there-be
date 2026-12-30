#!/usr/bin/env bash
# Builds the agent for both kinds of processors into agent/dist, as the image of the app has it.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(sed -nE 's/^  "version": "([^"]+)".*/\1/p' package.json)
docker run --rm -v "$PWD/agent:/agent" -w /agent -e CGO_ENABLED=0 -e GOFLAGS=-buildvcs=false \
  -e HOME=/tmp --user "$(id -u):$(id -g)" golang:1.27.5-trixie sh -c "
    for arch in amd64 arm64; do
      GOARCH=\$arch go build -trimpath -ldflags '-s -w -X main.version=$version' -o dist/let-there-be-agent-\$arch .
    done"
