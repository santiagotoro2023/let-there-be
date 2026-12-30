#!/usr/bin/env bash
# Tests the agent (docs/AGENT.md) in a container that has its own network, with a real WireGuard.
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -q -t let-there-be-agent-test -f agent/Dockerfile.test agent >/dev/null
# It makes networks and devices of its own, inside of the container only.
docker run --rm --cap-add NET_ADMIN --cap-add SYS_ADMIN --security-opt apparmor=unconfined \
  --sysctl net.ipv4.ip_forward=1 -e AGENT_REAL=1 -v "$PWD/agent:/agent:ro" -e GOFLAGS=-buildvcs=false \
  let-there-be-agent-test sh -c 'test -z "$(gofmt -l .)" && go vet ./... && go test -count=1 "$@" ./...' - "$@"
