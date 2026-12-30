#!/usr/bin/env bash
# Stops the test lab. With --delete it also removes its disk, its network and its image.
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/testlab/lab.sh
stop_lab
if [ "${1:-}" = --delete ]; then
  mine find /lab -mindepth 1 -delete
  rmdir "$lab"
  docker network rm "$network" >/dev/null
  docker image rm "$image" >/dev/null
fi
