#!/usr/bin/env bash
# Puts let-there-be-agent on this machine and connects it (docs/AGENT.md). Nobody types a password: the
# agent makes a key of its own, and this script hands it over.
#
# The line for the shell comes from Let There Be, which puts these before the script:
#   report_to   where to hand it over, with a code that works once. Or a file, if somebody fetches it
#   pin         the public key of the certificate there, if no known authority vouches for it
#   module      what the agent looks after here: wireguard, nginx or ollama
#   sum_amd64, sum_arm64   what the program has to be, byte for byte
#   asked       yes: somebody has said yes already
#   program     the agent, if it is here already
#   own         yes: the machine was made for this and has nobody else to look after it
#   renew       yes: the agent is here and connected already. It is only replaced, and keeps its key
set -euo pipefail

renew=${renew:-}
[ "$renew" = yes ] ||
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
unit=/etc/systemd/system/let-there-be-agent.service
[ "$renew" != yes ] || [ -e "$unit" ] || fail "There is no agent on this machine that could be renewed."

case $module in
  wireguard)
    title=WireGuard
    cat <<EOF

Let There Be wants to look after WireGuard on this machine ("$(hostname)").

  - It installs WireGuard and its own small program, let-there-be-agent.
  - The program may change the network of this machine, and nothing else on it.
  - Devices that are in /etc/wireguard/wg0.conf already stay as they are.
EOF
    ;;
  nginx)
    title=NGINX
    cat <<EOF

Let There Be wants to look after NGINX on this machine ("$(hostname)").

  - It installs NGINX, unless it is here already, and its own small program, let-there-be-agent.
  - Files of NGINX that are here already stay as they are.
  - The program may change every file of NGINX. NGINX runs as root, so whoever can do that can do
    nearly everything on this machine.
EOF
    ;;
  ollama)
    title=Ollama
    cat <<EOF

Let There Be wants to look after Ollama on this machine ("$(hostname)").

  - It installs Ollama, unless it is here already, and its own small program, let-there-be-agent.
  - If there is a graphics card, the installer of Ollama also installs what drives it.
  - The program may change the settings of Ollama and start it again, and nothing else here.
EOF
    ;;
  *) fail "This script does not know \"$module\"." ;;
esac
cat <<EOF

To take it back later: let-there-be-agent-remove

EOF
answer=${asked:-}
[ -n "$answer" ] || read -r -p "Go on? [y/N] " answer </dev/tty || true
case $answer in
  [yYjJ]*) ;;
  *) fail "Nothing was changed." ;;
esac

echo
echo "Installing $title"
export DEBIAN_FRONTEND=noninteractive
packages() {
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq --no-install-recommends "$@" >/dev/null
}
# A machine that has just been made is often busy with its own first updates.
apt-get -o DPkg::Lock::Timeout=300 update -qq
packages curl ca-certificates iproute2

if [ "${own:-}" = yes ]; then
  packages unattended-upgrades qemu-guest-agent
  # The package leaves it to a question that nobody is asked here.
  printf 'APT::Periodic::%s "1";\n' Update-Package-Lists Unattended-Upgrade \
    >/etc/apt/apt.conf.d/20auto-upgrades
  systemctl start qemu-guest-agent || true
fi

folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT

prepare_wireguard() {
  packages wireguard-tools nftables
  # In a container the kernel is the one of its host.
  if ! ip link add let-there-be-t type wireguard 2>/dev/null; then
    modprobe wireguard 2>/dev/null || true
    ip link add let-there-be-t type wireguard 2>/dev/null ||
      fail "The kernel here has no WireGuard. In a container, run \"modprobe wireguard\" on its host first."
  fi
  ip link delete let-there-be-t
}

# The installer of Ollama itself, in the version that we have tried and byte for byte the same.
ollama_version=0.40.26
ollama_sum=7ff5d54b5291233de8b689500e1b4507b489abf5878f349211bbe2e0210f4ca7
prepare_ollama() {
  if command -v ollama >/dev/null && systemctl cat ollama.service >/dev/null 2>&1; then
    echo "Ollama is here already and stays as it is"
    return
  fi
  packages zstd pciutils
  local cards
  cards=$(lspci -n | awk '$2 ~ /^03/ { sub(":.*", "", $3); print $3 }')
  if grep -q 10de <<<"$cards"; then
    echo "Found a graphics card of NVIDIA. Its driver takes a few minutes"
    # The free driver takes the card first, and then the one that Ollama needs does not get it.
    printf 'blacklist nouveau\noptions nouveau modeset=0\n' >/etc/modprobe.d/let-there-be-nouveau.conf
  fi
  if grep -q 1002 <<<"$cards"; then
    echo "Found a graphics card of AMD"
    if [ -f /etc/apt/sources.list.d/debian.sources ]; then
      sed -i '/^Components:/ { /non-free-firmware/! s/$/ non-free-firmware/ }' \
        /etc/apt/sources.list.d/debian.sources
      apt-get -o DPkg::Lock::Timeout=300 update -qq
    fi
    packages firmware-amd-graphics || echo "The firmware for it is not to be had here"
  fi
  curl -fsSL --retry 3 -o "$folder/ollama.sh" \
    "https://github.com/ollama/ollama/releases/download/v$ollama_version/install.sh"
  echo "$ollama_sum  $folder/ollama.sh" | sha256sum --check --quiet ||
    fail "The installer of Ollama did not arrive as it should."
  # It shows how far it is on one line that never ends, which fills every log.
  OLLAMA_VERSION=$ollama_version sh "$folder/ollama.sh" </dev/null 2>&1 | tr '\r' '\n' | grep -v '[#%]' ||
    true
  command -v ollama >/dev/null || fail "Ollama could not be installed."
  systemctl enable --quiet --now ollama
  # What drives a card is there only after a new start.
  if grep -qE '10de|1002' <<<"$cards"; then touch /run/let-there-be-restart; fi
}

# Those that nginx.org signs its packages with. Any other key in the file is left out.
nginx_keys=(
  8540A6F18833A80E9C1653A42FD21310B49F6B46
  573BFD6B3D8FBC641079A6ABABF5BD827BD9BF62
  9E9BE90EACBCDE69FE9B204CBCDCD8A38D88A2B3
)
prepare_nginx() {
  if command -v nginx >/dev/null && systemctl cat nginx.service >/dev/null 2>&1; then
    echo "NGINX is here already and stays as it is"
    return
  fi
  local taken
  taken=$(ss -Hltnp '( sport = :80 or sport = :443 )' | sed -nE 's/.*users:\(\("([^"]+)".*/\1/p' | sort -u | head -1)
  [ -z "$taken" ] ||
    fail "Another program ($taken) answers on port 80 or 443 here. NGINX needs both. Nothing was installed."
  packages gnupg
  local system release
  system=$(sed -nE 's/^ID="?([a-z]+)"?$/\1/p' /etc/os-release)
  release=$(sed -nE 's/^VERSION_CODENAME="?([a-z]+)"?$/\1/p' /etc/os-release)
  curl -fsSL --retry 3 -o "$folder/nginx.key" https://nginx.org/keys/nginx_signing.key
  install -d -m 700 "$folder/keys"
  gpg --homedir "$folder/keys" --batch --quiet --import "$folder/nginx.key" 2>/dev/null || true
  gpg --homedir "$folder/keys" --batch --quiet --export "${nginx_keys[@]}" >"$folder/nginx.gpg"
  gpgconf --homedir "$folder/keys" --kill all 2>/dev/null || true
  [ -s "$folder/nginx.gpg" ] || fail "The keys of nginx.org are not the ones that this script knows."
  install -m 644 "$folder/nginx.gpg" /usr/share/keyrings/nginx-archive-keyring.gpg
  echo "deb [signed-by=/usr/share/keyrings/nginx-archive-keyring.gpg] https://nginx.org/packages/$system $release nginx" \
    >/etc/apt/sources.list.d/nginx.list
  # The system has an older one of its own.
  printf 'Package: *\nPin: origin nginx.org\nPin: release o=nginx\nPin-Priority: 900\n' \
    >/etc/apt/preferences.d/99nginx
  if [ "${own:-}" = yes ]; then
    # Otherwise only the packages of the system are brought up to date by themselves.
    # shellcheck disable=SC2016 # Its own program fills that in.
    echo 'Unattended-Upgrade::Origins-Pattern { "origin=nginx,codename=${distro_codename}"; };' \
      >/etc/apt/apt.conf.d/52let-there-be-nginx
  fi
  apt-get -o DPkg::Lock::Timeout=300 update -qq
  packages nginx
  # Its welcome page would answer every name. Instead, a name that nobody has set up gets no answer.
  local six=''
  [ ! -e /proc/net/if_inet6 ] || six=yes
  {
    echo "# Names that no site here has get no answer. Made by Let There Be, and yours to change."
    echo "server {"
    echo "    listen 80 default_server;"
    [ -z "$six" ] || echo "    listen [::]:80 default_server;"
    echo "    listen 443 ssl default_server;"
    [ -z "$six" ] || echo "    listen [::]:443 ssl default_server;"
    echo "    ssl_reject_handshake on;"
    echo "    return 444;"
    echo "}"
  } >/etc/nginx/conf.d/default.conf
  nginx -t 2>"$folder/nginx.txt" || fail "NGINX does not accept its first configuration: $(cat "$folder/nginx.txt")"
  systemctl enable --quiet nginx
  systemctl restart nginx
}
# Gets the certificates (docs/AGENT.md). The same version as in agent/Dockerfile.test and
# apps/server/src/connectors/nginx/providers.json.
lego_version=5.10.3
prepare_certificates() {
  local place=/usr/local/lib/let-there-be sum
  case $arch in
    amd64) sum=7cc659e72831edb002a772269b8c23eddb258f620ab2b3406bda52ea3223aa24 ;;
    arm64) sum=0332bfe7917da3799c1d0e0cba9e4720bdcb757cd7bd2d25495580079be42999 ;;
  esac
  if [ "$("$place/lego" --version 2>/dev/null | cut -d ' ' -f 3)" = "$lego_version" ]; then return; fi
  echo "Fetching what gets the certificates"
  curl -fsSL --retry 3 -o "$folder/lego.tar.gz" \
    "https://github.com/go-acme/lego/releases/download/v$lego_version/lego_v${lego_version}_linux_$arch.tar.gz"
  echo "$sum  $folder/lego.tar.gz" | sha256sum --check --quiet ||
    fail "The program for the certificates did not arrive as it should."
  tar -xzf "$folder/lego.tar.gz" -C "$folder" lego
  install -D -m 755 -o root -g root "$folder/lego" "$place/lego"
}

"prepare_$module"
[ "$module" != nginx ] || prepare_certificates

echo "Installing the agent"
check=()
[ -z "$pin" ] || check=(--insecure --pinnedpubkey "$pin")
if [ -n "$program" ]; then
  cp "$program" "$folder/agent"
else
  curl -fsS "${check[@]}" -o "$folder/agent" "$report_to/agent-$arch"
fi
echo "$sum  $folder/agent" | sha256sum --check --quiet || fail "The program did not arrive as it should."

if [ "$renew" = yes ]; then
  cp -p /usr/local/bin/let-there-be-agent "$folder/agent.before"
  cp -p "$unit" "$folder/unit.before"
fi
install -m 755 "$folder/agent" /usr/local/bin/let-there-be-agent

# What it looks after here already goes on. Every module adds only what it needs.
modules=$module
if [ -e "$unit" ]; then
  already=$(sed -nE 's/^Environment="?AGENT_MODULES=([a-z ]*)"?$/\1/p' "$unit")
  for one in $already; do
    [ "$one" = "$module" ] || modules="$modules $one"
  done
fi
capabilities=''
writes=''
for one in $modules; do
  case $one in
    wireguard)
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
      # Only what WireGuard needs: interfaces, routes and the rules of the firewall.
      capabilities="$capabilities CAP_NET_ADMIN"
      writes="$writes /etc/wireguard"
      ;;
    nginx)
      # "nginx -t" opens the ports and logs that the files name, and gives its folders to its workers.
      # Without one of these three it calls every configuration wrong.
      capabilities="$capabilities CAP_CHOWN CAP_DAC_OVERRIDE CAP_NET_BIND_SERVICE"
      writes="$writes /etc/nginx /run /var/log/nginx -/var/cache/nginx -/var/lib/nginx"
      ;;
    ollama)
      # It speaks with systemd as root, and needs nothing beyond that.
      install -d /etc/systemd/system/ollama.service.d
      writes="$writes /etc/systemd/system/ollama.service.d"
      ;;
  esac
done
capabilities=${capabilities# }
writes=${writes# }

cat >"$unit" <<EOF
[Unit]
Description=Let There Be agent
After=network-online.target
Wants=network-online.target

[Service]
Environment="AGENT_MODULES=$modules"
ExecStart=/usr/local/bin/let-there-be-agent serve
Restart=always
RestartSec=2
StateDirectory=let-there-be-agent
StateDirectoryMode=0700
UMask=0077
CapabilityBoundingSet=$capabilities
AmbientCapabilities=$capabilities
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=$writes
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
# Takes the agent away. What it looked after stays: the VPN starts with the machine as WireGuard does it
# itself, NGINX goes on with its files, and Ollama keeps its settings and models.
set -e
systemctl disable --now let-there-be-agent
rm -rf /etc/systemd/system/let-there-be-agent.service /var/lib/let-there-be-agent \
  /usr/local/bin/let-there-be-agent
systemctl daemon-reload
echo "The agent is gone."
if [ -e /etc/wireguard/wg0.conf ]; then
  systemctl enable wg-quick@wg0
  echo "Until the next start, what each device may reach stays limited as it was."
fi
rm -f /usr/local/bin/let-there-be-agent-remove
EOF
chmod 755 /usr/local/bin/let-there-be-agent-remove

answers() {
  local try
  for try in 1 2 3 4 5 6 7 8 9 10; do
    if curl -ksS -o /dev/null https://127.0.0.1:9443/ 2>/dev/null; then return 0; fi
    [ "$try" -eq 10 ] || sleep 1
  done
  return 1
}
if [ "$renew" = yes ]; then
  systemctl daemon-reload
  systemctl restart let-there-be-agent || true
  if ! answers; then
    install -m 755 "$folder/agent.before" /usr/local/bin/let-there-be-agent
    cp -p "$folder/unit.before" "$unit"
    systemctl daemon-reload
    systemctl restart let-there-be-agent || true
    fail "The new agent does not start. The one from before runs again."
  fi
  echo "The agent is version $(let-there-be-agent version) now."
  exit 0
fi

# The agent starts the VPN itself, so that what devices may reach is there from the first moment.
[ "$module" != wireguard ] || systemctl disable wg-quick@wg0 >/dev/null 2>&1 || true
# It holds the old key otherwise.
systemctl stop let-there-be-agent 2>/dev/null || true
key=$(STATE_DIRECTORY=/var/lib/let-there-be-agent let-there-be-agent enroll "$module")
systemctl daemon-reload
systemctl enable --quiet --now let-there-be-agent

if command -v ufw >/dev/null && grep -q "Status: active" <<<"$(ufw status)"; then
  ufw allow 9443/tcp >/dev/null
  echo "Opened the firewall (ufw) for the agent, port 9443"
fi
if [ "$module" = wireguard ] && command -v ufw >/dev/null &&
  grep -q "Status: active" <<<"$(ufw status)"; then
  port=$(sed -nE 's/^ *ListenPort *= *([0-9]+).*/\1/p' /etc/wireguard/wg0.conf | head -1)
  ufw allow "${port:-51820}/udp" >/dev/null
  ufw route allow in on wg0 >/dev/null
  echo "Opened the firewall (ufw) for port ${port:-51820} and the devices"
fi
if [ "$module" = nginx ] && command -v ufw >/dev/null && grep -q "Status: active" <<<"$(ufw status)"; then
  ufw allow 80,443/tcp >/dev/null
  echo "Opened the firewall (ufw) for NGINX, ports 80 and 443"
fi

part() { sed -nE "s/.*\"$1\":\"([^\"]+)\".*/\1/p" <<<"$key"; }
addresses=$(ip -o address show scope global | awk '$2 != "wg0" { sub("/.*", "", $4); printf "%s\"%s\"", sep, $4; sep="," }')
answers || fail "The agent does not start. See: journalctl -u let-there-be-agent"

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
if [ -e /run/let-there-be-restart ]; then
  echo "Start this machine again when it suits you. Only then does Ollama use the graphics card."
fi
echo "Done. Go back to Let There Be."
