#!/usr/bin/env bash
# A shell on the Proxmox of the test lab, or one command there.
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/testlab/lab.sh
in_lab "$@"
