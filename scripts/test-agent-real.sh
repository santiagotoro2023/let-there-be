#!/usr/bin/env bash
# Runs the tests of the connector against the real agent with a real WireGuard, in a container.
set -euo pipefail
cd "$(dirname "$0")/.."
scripts/build-agent.sh
docker build -q -t let-there-be-agent-test -f agent/Dockerfile.test agent >/dev/null
name=let-there-be-agent-real
docker run -d --rm --name "$name" --cap-add NET_ADMIN --sysctl net.ipv4.ip_forward=1 \
  -v "$PWD/agent/dist:/dist:ro" -e AGENT_MODULES=wireguard -e STATE_DIRECTORY=/state \
  -p 127.0.0.1::9443 let-there-be-agent-test sleep infinity >/dev/null
trap 'docker stop -t 1 "$name" >/dev/null' EXIT
program=/dist/let-there-be-agent-$(dpkg --print-architecture)
key=$(docker exec "$name" "$program" enroll wireguard)
docker exec -d "$name" sh -c "$program serve >/proc/1/fd/1 2>&1"
part() { sed -nE "s/.*\"$1\":\"([^\"]+)\".*/\1/p" <<<"$key"; }
sleep 2
WIREGUARD_URL=https://$(docker port "$name" 9443/tcp | head -1)/ WIREGUARD_SECRET=$(part token) \
  WIREGUARD_FINGERPRINT=$(part fingerprint) pnpm test:real wireguard </dev/null ||
  { docker logs "$name"; exit 1; }
