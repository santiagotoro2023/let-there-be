#!/usr/bin/env bash
# Puts let-there-be-agent on this machine and connects it (docs/AGENT.md). Nobody types a password: the
# agent makes a key of its own, and this script hands it over.
#
# The line for the shell comes from Let There Be, which puts these before the script:
#   report_to   where to hand it over, with a code that works once. Or a file, if somebody fetches it
#   pin         the public key of the certificate there, if no known authority vouches for it
#   module      what the agent looks after here: wireguard
#   sum_amd64, sum_arm64   what the program has to be, byte for byte
#   asked       yes: somebody has said yes already
#   program     the agent, if it is here already
#   own         yes: the machine was made for this and has nobody else to look after it
set -euo pipefail

: "${report_to:?This script needs the line that Let There Be shows. Open it there: Add app.}"
pin=${pin:-}
module=${module:-wireguard}
sum_amd64=${sum_amd64:-}
sum_arm64=${sum_arm64:-}
program=${program:-}

fail() {
  echo
  echo "$*" >&2
  exit 1
}
[ "$(id -u)" = 0 ] || fail "Please run this as root. With sudo, put it before the line: sudo bash -c ..."
command -v apt-get >/dev/null || fail "This works on Debian and Ubuntu for now."
command -v systemctl >/dev/null || fail "This machine has no systemd, which the agent needs."
case $(uname -m) in
  x86_64) arch=amd64 sum=$sum_amd64 ;;
  aarch64) arch=arm64 sum=$sum_arm64 ;;
  *) fail "There is no agent for this kind of processor: $(uname -m)." ;;
esac

cat <<EOF

Let There Be wants to look after WireGuard on this machine ("$(hostname)").

  - It installs WireGuard and its own small program, let-there-be-agent.
  - The program may change the network of this machine, and nothing else on it.
  - Devices that are in /etc/wireguard/wg0.conf already stay as they are.

To take it back later: let-there-be-agent-remove

EOF
answer=${asked:-}
[ -n "$answer" ] || read -r -p "Go on? [y/N] " answer </dev/tty || true
case $answer in
  [yYjJ]*) ;;
  *) fail "Nothing was changed." ;;
esac

echo
echo "Installing WireGuard"
export DEBIAN_FRONTEND=noninteractive
# A machine that has just been made is often busy with its own first updates.
apt-get -o DPkg::Lock::Timeout=300 update -qq
apt-get -o DPkg::Lock::Timeout=300 install -y -qq --no-install-recommends \
  wireguard-tools nftables iproute2 curl ca-certificates >/dev/null

if [ "${own:-}" = yes ]; then
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq --no-install-recommends \
    unattended-upgrades qemu-guest-agent >/dev/null
  # The package leaves it to a question that nobody is asked here.
  printf 'APT::Periodic::%s "1";\n' Update-Package-Lists Unattended-Upgrade \
    >/etc/apt/apt.conf.d/20auto-upgrades
  systemctl start qemu-guest-agent || true
fi

# In a container the kernel is the one of its host.
if ! ip link add let-there-be-t type wireguard 2>/dev/null; then
  modprobe wireguard 2>/dev/null || true
  ip link add let-there-be-t type wireguard 2>/dev/null ||
    fail "The kernel here has no WireGuard. In a container, run \"modprobe wireguard\" on its host first."
fi
ip link delete let-there-be-t

echo "Installing the agent"
check=()
[ -z "$pin" ] || check=(--insecure --pinnedpubkey "$pin")
folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
if [ -n "$program" ]; then
  cp "$program" "$folder/agent"
else
  curl -fsS "${check[@]}" -o "$folder/agent" "$report_to/agent-$arch"
fi
echo "$sum  $folder/agent" | sha256sum --check --quiet || fail "The program did not arrive as it should."
install -m 755 "$folder/agent" /usr/local/bin/let-there-be-agent
install -d -m 700 /etc/wireguard

cat >/etc/sysctl.d/60-let-there-be-agent.conf <<EOF
# Devices of the VPN reach other machines only through this one.
net.ipv4.ip_forward = 1
net.ipv6.conf.all.forwarding = 1
# With forwarding on, a machine would no longer take its own address from the router.
net.ipv6.conf.all.accept_ra = 2
net.ipv6.conf.default.accept_ra = 2
EOF
sysctl --quiet --system >/dev/null 2>&1 || true

cat >/etc/systemd/system/let-there-be-agent.service <<EOF
[Unit]
Description=Let There Be agent
After=network-online.target
Wants=network-online.target

[Service]
Environment=AGENT_MODULES=$module
ExecStart=/usr/local/bin/let-there-be-agent serve
Restart=always
RestartSec=2
StateDirectory=let-there-be-agent
StateDirectoryMode=0700
UMask=0077
# Only what WireGuard needs: interfaces, routes and the rules of the firewall.
CapabilityBoundingSet=CAP_NET_ADMIN
AmbientCapabilities=CAP_NET_ADMIN
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=/etc/wireguard
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectControlGroups=yes
ProtectKernelLogs=yes
ProtectClock=yes
ProtectHostname=yes
RestrictSUIDSGID=yes
RestrictRealtime=yes
LockPersonality=yes
MemoryDenyWriteExecute=yes
SystemCallArchitectures=native
RestrictAddressFamilies=AF_INET AF_INET6 AF_NETLINK AF_UNIX

[Install]
WantedBy=multi-user.target
EOF

cat >/usr/local/bin/let-there-be-agent-remove <<'EOF'
#!/bin/sh
# Takes the agent away. The VPN and its file stay, and start with the machine as WireGuard does it itself.
set -e
systemctl disable --now let-there-be-agent
rm -rf /etc/systemd/system/let-there-be-agent.service /var/lib/let-there-be-agent \
  /usr/local/bin/let-there-be-agent
systemctl daemon-reload
[ ! -e /etc/wireguard/wg0.conf ] || systemctl enable wg-quick@wg0
echo "The agent is gone. Until the next start, what each device may reach stays limited as it was."
rm -f /usr/local/bin/let-there-be-agent-remove
EOF
chmod 755 /usr/local/bin/let-there-be-agent-remove

# The agent starts the VPN itself, so that what devices may reach is there from the first moment.
systemctl disable wg-quick@wg0 >/dev/null 2>&1 || true
# It holds the old key otherwise.
systemctl stop let-there-be-agent 2>/dev/null || true
key=$(STATE_DIRECTORY=/var/lib/let-there-be-agent let-there-be-agent enroll "$module")
systemctl daemon-reload
systemctl enable --quiet --now let-there-be-agent

if command -v ufw >/dev/null && grep -q "Status: active" <<<"$(ufw status)"; then
  port=$(sed -nE 's/^ *ListenPort *= *([0-9]+).*/\1/p' /etc/wireguard/wg0.conf | head -1)
  ufw allow 9443/tcp >/dev/null
  ufw allow "${port:-51820}/udp" >/dev/null
  ufw route allow in on wg0 >/dev/null
  echo "Opened the firewall (ufw) for the agent, port ${port:-51820} and the devices"
fi

part() { sed -nE "s/.*\"$1\":\"([^\"]+)\".*/\1/p" <<<"$key"; }
addresses=$(ip -o address show scope global | awk '$2 != "wg0" { sub("/.*", "", $4); printf "%s\"%s\"", sep, $4; sep="," }')
for try in 1 2 3 4 5 6 7 8 9 10; do
  if curl -ksS -o /dev/null https://127.0.0.1:9443/ 2>/dev/null; then break; fi
  [ "$try" -lt 10 ] || fail "The agent does not start. See: journalctl -u let-there-be-agent"
  sleep 1
done

report=$(
  cat <<EOF
{"secret":"$(part token)","fingerprint":"$(part fingerprint)","version":"$(let-there-be-agent version)",
"module":"$module","machine":"$(hostname | tr -cd 'A-Za-z0-9.-')","addresses":[$addresses]}
EOF
)
if [[ $report_to == /* ]]; then
  (umask 077 && echo "$report" >"$report_to")
  exit 0
fi

echo "Telling Let There Be"
origin=$(sed -E 's|^(https?://[^/]+).*|\1|' <<<"$report_to")
# On standard input, so that no list of programs shows the key.
status=$(curl -sS --max-time 60 "${check[@]}" -o "$folder/answer" -w '%{http_code}' \
  -H 'content-type: application/json' -H 'x-requested-with: let-there-be' -H "origin: $origin" \
  --data-binary @- "$report_to" <<<"$report") || fail "Let There Be does not answer. Run the same line again in a moment."
[ "$status" = 200 ] || fail "Let There Be could not connect: $(cat "$folder/answer")
It has to reach this machine on port 9443. Run the same line again once that works."
echo
echo "Done. Go back to Let There Be."
