#!/usr/bin/env bash
# Tests the agent (docs/AGENT.md) in containers that have their own network: with a real WireGuard and
# the NGINX of Debian, and at the same time with both that nginx.org hands out.
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -q -t let-there-be-agent-test -f agent/Dockerfile.test agent >/dev/null
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Compiled parts stay for the next time.
docker run --rm -v let-there-be-go-cache:/root/.cache/go-build -v "$PWD/agent:/agent:ro" -v "$work:/out" -e GOFLAGS=-buildvcs=false let-there-be-agent-test \
  sh -c "if gofmt -l . | grep .; then echo 'Not formatted, see above: gofmt -w'; exit 1; fi; go vet ./... && CGO_ENABLED=0 go test -c -o /out/tests . && chown -R $(id -u) /out"

# It makes networks and devices of its own, inside of the container only.
tests() {
  local image=$1 run=$2 name=$3
  if docker run --rm --cap-add NET_ADMIN --cap-add SYS_ADMIN --security-opt apparmor=unconfined \
    --sysctl net.ipv4.ip_forward=1 -e AGENT_REAL=1 -v "$work/tests:/tests:ro" --entrypoint /tests \
    "$image" -test.count=1 -test.timeout=90s "$run" >"$work/$name.log" 2>&1; then
    echo "ok: $name"
  else
    cat "$work/$name.log"
    echo "failed: $name"
    return 1
  fi
}
phone='^TestAPhone'
wireguard='^Test(Another|TheServer|TheAddress|ABroken|APowerCutLeaves|Nobody|AKey|Traffic|Resolvers)'
nginx='^Test(Ollama|APort|Reads|Doors|ASite|ALink|What|Without|Dies|APowerCutAt|Logs)'
certificates='^Test(Certificate|Ways)'
running=()
if [ -z "${1:-}" ]; then
  # They wait for others, so each gets a container of its own.
  tests let-there-be-agent-test "-test.run=$phone" wireguard-phone & running+=($!)
  tests let-there-be-agent-test "-test.run=$certificates" certificates & running+=($!)
fi
tests let-there-be-agent-test "-test.run=${1:-$wireguard}" wireguard & running+=($!)
tests let-there-be-agent-test "-test.run=${1:-$nginx}" nginx-debian & running+=($!)
# Stable and mainline on 30.12.2026.
tests nginx:stable "-test.run=${1:-$nginx}" nginx-stable & running+=($!)
tests nginx:mainline "-test.run=${1:-$nginx}" nginx-mainline & running+=($!)
failed=0
for one in "${running[@]}"; do wait "$one" || failed=1; done
exit "$failed"
