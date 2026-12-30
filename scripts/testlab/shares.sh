#!/usr/bin/env bash
# Gives the test host something to find: a folder for the network in two ways, a disk for the network
# in two ways, and a ZFS pool. `pnpm test:real lists` looks for them. Can be run again at any time.
set -euo pipefail
cd "$(dirname "$0")/../.."
scripts/testlab/shell.sh "$(
  cat <<'EOF'
set -e
[ "$(hostname)" = let-there-be-test ] || { echo "This is not the test host." >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq || true
apt-get install -y -qq --no-install-recommends nfs-kernel-server samba targetcli-fb >/dev/null
address=172.30.77.10
name=2026-12.com.example:tests
mkdir -p /srv/tests-files /srv/tests-films

cat >/etc/exports <<END
/srv/tests-files 172.30.77.0/24(rw,no_subtree_check)
/srv/tests-films *(ro,no_subtree_check)
END
exportfs -ra

if ! grep -q tests-files /etc/samba/smb.conf; then
  cat >>/etc/samba/smb.conf <<END

[tests-files]
 path = /srv/tests-files
 guest ok = yes
[tests-films]
 path = /srv/tests-films
 guest ok = yes
END
fi
systemctl restart smbd

if ! targetcli ls "/iscsi/iqn.$name" >/dev/null 2>&1; then
  truncate -s 64M /srv/tests-disk.img
  targetcli /backstores/fileio create tests /srv/tests-disk.img >/dev/null
  targetcli /iscsi create "iqn.$name" >/dev/null
  targetcli "/iscsi/iqn.$name/tpg1/luns" create /backstores/fileio/tests >/dev/null
fi

modprobe nvmet-tcp
cd /sys/kernel/config/nvmet
mkdir -p "subsystems/nqn.$name"
echo 1 >"subsystems/nqn.$name/attr_allow_any_host"
if [ ! -d ports/1 ]; then
  mkdir ports/1
  echo ipv4 >ports/1/addr_adrfam
  echo tcp >ports/1/addr_trtype
  echo $address >ports/1/addr_traddr
  echo 4420 >ports/1/addr_trsvcid
fi
[ -e "ports/1/subsystems/nqn.$name" ] ||
  ln -s "/sys/kernel/config/nvmet/subsystems/nqn.$name" ports/1/subsystems/

if ! zpool list tests-pool >/dev/null 2>&1; then
  truncate -s 200M /srv/tests-pool.img
  zpool create -f tests-pool /srv/tests-pool.img
fi
echo "Ready to be found."
EOF
)"
