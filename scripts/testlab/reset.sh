#!/usr/bin/env bash
# The test lab as it was right after the installation: nothing of ours is on it.
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/testlab/lab.sh
stop_lab
fresh_disk
exec scripts/testlab/up.sh
