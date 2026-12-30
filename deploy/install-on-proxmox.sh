#!/usr/bin/env bash
# Puts Let There Be on a Proxmox VE host: in a small virtual machine of its own, and connected with the
# host, so that apps can be installed from the browser right away. For the shell of the host, as root.
#
#   install-on-proxmox.sh [options]
#
# --address  Its fixed address with the length, for example 192.168.1.20/24. Without: the router gives one.
# --scope    own (without it): it changes only machines that it has made. whole: everything on this host.
# --name     What the machine is called, also its hostname. Without: it asks, and proposes let-there-be.
# --storage, --bridge   Without them it asks if there are several, and proposes the storage with the most
#            space and the bridge that leads out.
# --id       Without: the next free number.
# --cores, --memory, --disk   2 cores, 2048 MiB, 40 GiB. The disk only takes what is really used.
# --origin   The address people will use, if it is another one.
# --yes      Asks nothing, and takes what it would have proposed.
# --from     A folder with install.sh and image.tar, for a host that cannot reach the internet for them.
# shellcheck disable=SC2016 # what stands in single quotes here is Perl and awk
set -euo pipefail

releases=https://github.com/santiagotoro2023/let-there-be/releases/latest/download
images=https://cloud.debian.org/images/cloud/trixie/latest
image=debian-13-genericcloud-amd64.qcow2

work=
made=
spinning=
begun=

# Colours and signs only where somebody looks at them.
bold='' dim='' accent='' green='' red='' plain='' tick='ok' cross='failed' turns=('|' '/' '-')
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-dumb}" != dumb ]; then
  bold=$'\e[1m' dim=$'\e[2m' accent=$'\e[38;5;141m' green=$'\e[32m' red=$'\e[31m' plain=$'\e[0m'
  if [ "$(locale charmap 2>/dev/null)" = UTF-8 ]; then
    tick='✓' cross='✗' turns=(⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏)
  fi
fi

heading() { printf '\n  %s%s%s\n\n' "$bold$accent" "$1" "$plain"; }
line() { printf '  %s\n' "$*"; }
fact() { printf '  %s%-10s%s %s\n' "$dim" "$1" "$plain" "$2"; }

# One thing after the other, each with a sign while it runs and the time it took.
step() {
  finish
  begun=$1
  SECONDS=0
  if [ -z "$accent" ]; then
    line "$begun ..."
    return
  fi
  while :; do
    for one in "${turns[@]}"; do
      printf '\r  %s%s%s %s ' "$accent" "$one" "$plain" "$begun"
      sleep 0.1
    done
  done &
  spinning=$!
}
finish() {
  [ -n "$begun" ] || return 0
  hush
  [ -z "$accent" ] || printf '\r\e[K  %s%s%s %s %s%s s%s\n' "$green" "${1:-$tick}" "$plain" "$begun" "$dim" "$SECONDS" "$plain"
  begun=
}
hush() {
  [ -n "$spinning" ] || return 0
  kill "$spinning" 2>/dev/null || true
  wait "$spinning" 2>/dev/null || true
  spinning=
}

fail() {
  hush
  [ -z "$begun" ] || [ -z "$accent" ] || printf '\r\e[K  %s%s%s %s\n' "$red" "$cross" "$plain" "$begun"
  begun=
  printf '\n  %s%s%s\n' "$red" "$*" "$plain" >&2
  exit 1
}

# ask <into> <question> <proposal>: an empty answer takes the proposal.
ask() {
  local typed
  printf '  %s %s[%s]%s: ' "$2" "$dim" "$3" "$plain"
  read -r typed </dev/tty 2>/dev/null || fail 'Nobody can answer here. Give the answers as options, and --yes.'
  printf -v "$1" %s "${typed:-$3}"
}
# pick <into> <question> <lines of "value TAB words">: the first one is proposed.
pick() {
  local lines number=0 value words choice one
  mapfile -t lines <<<"$3"
  line "$2"
  for one in "${lines[@]}"; do
    number=$((number + 1))
    IFS=$'\t' read -r value words <<<"$one"
    printf '    %s%d%s  %-16s %s%s%s\n' "$accent" "$number" "$plain" "$value" "$dim" "$words" "$plain"
  done
  while :; do
    ask choice 'Number' 1
    if [[ $choice =~ ^[0-9]+$ ]] && [ "$choice" -ge 1 ] && [ "$choice" -le "$number" ]; then break; fi
    line "${red}There are the numbers 1 to $number.$plain"
  done
  IFS=$'\t' read -r value words <<<"${lines[choice - 1]}"
  printf -v "$1" %s "$value"
  echo
}
# Whatever goes wrong: nothing half made stays, and never anything that was there before.
tidy() {
  local code=$? user token
  hush
  if [ -n "$made" ] && [ "$code" -ne 0 ]; then
    printf '  %s\n' "Removing the machine $made again, because it is not finished." >&2
    qm stop "$made" >/dev/null 2>&1 || true
    qm destroy "$made" --purge >/dev/null 2>&1 || printf '  %s\n' "That did not work. Please delete it yourself." >&2
  fi
  if [ -n "$made" ] && [ -f "$work/report" ]; then
    IFS='!' read -r user token < <(json 'print decode_json($_)->{token}, "\n"' <"$work/report")
    pveum user token delete "$user" "$token" >/dev/null 2>&1 || true
  fi
  [ -z "$work" ] || rm -rf "$work"
}
trap tidy EXIT
trap 'exit 130' INT TERM

json() { perl -MJSON -0777 -ne "$1"; }

# What the machine writes on its console: its address, and by which key it can be recognised.
console() { tr -d '\r' <"$work/console" | sed 's/\x1b\[[0-9;?]*[a-zA-Z]//g'; }

get_image() {
  # Where Proxmox looks for images, so that the next machines need no download.
  local folder=/var/lib/vz/import sum
  [ "$(df --output=avail -k /var/lib/vz | tail -1)" -gt 1000000 ] || fail 'There is less than 1 GB free on /var/lib/vz.'
  mkdir -p "$folder"
  sum=$(curl -fsS --max-time 60 "$images/SHA512SUMS" | grep " $image\$") || fail "$images cannot be reached."
  if ! (cd "$folder" && sha512sum --check --status <<<"$sum" 2>/dev/null); then
    step 'Downloading Debian 13'
    curl -fL --no-progress-meter -o "$folder/.$image" "$images/$image" || fail 'The download broke off.'
    (cd "$folder" && sha512sum --check --status <<<"${sum/ $image/ .$image}") ||
      { rm -f "$folder/.$image" && fail 'The download is damaged. Nothing was installed.'; }
    mv "$folder/.$image" "$folder/$image"
  fi
  disk=$folder/$image
}

main() {
  local address='' gateway='' scope=own storage='' bridge='' id='' name='' origin=''
  local cores=2 memory=2048 size=40 yes='' from='' disk=''
  while [ $# -gt 0 ]; do
    case $1 in
      --yes) yes=yes && shift && continue ;;
      --address | --scope | --storage | --bridge | --id | --name | --cores | --memory | --origin | --from)
        printf -v "${1#--}" %s "${2:?What comes after $1?}"
        ;;
      --disk) size=${2:?How large?} ;;
      *) fail "Unknown: $1. The first lines of this script say what there is." ;;
    esac
    shift 2
  done

  [ "$(id -u)" = 0 ] || fail 'Please run this as root, in the shell of the Proxmox host.'
  command -v pveversion >/dev/null || fail 'This is not a Proxmox VE host. For any other Debian 13 there is install.sh.'
  local version
  version=$(pveversion | sed -E 's|^pve-manager/([0-9.]+).*|\1|')
  [ "${version%%.*}" -ge 8 ] || fail "Let There Be needs Proxmox VE 8 or newer. This is $version."
  [ "$(uname -m)" = x86_64 ] || fail 'This works only on a host with an Intel or AMD processor so far.'
  [[ $scope =~ ^(own|whole)$ ]] || fail '--scope is own or whole.'

  local machines storages bridges
  machines=$(pvesh get /cluster/resources --type vm --output-format json | json 'print map { ($_->{name} // "") . "\t$_->{vmid}\n" } @{ decode_json($_) }')
  # The one with the most space first, and the bridge that leads out first.
  storages=$(pvesh get "/nodes/$(hostname)/storage" --content images --enabled 1 --output-format json |
    json 'print map { sprintf "%s\t%s, %.0f GB free\n", $_->{storage}, $_->{type}, $_->{avail} / 1e9 }
      sort { $b->{avail} <=> $a->{avail} } grep { $_->{active} } @{ decode_json($_) }')
  [ -n "$storages" ] || fail 'No storage of this host takes the disks of machines.'
  local all_bridges
  all_bridges=$(pvesh get "/nodes/$(hostname)/network" --type any_bridge --output-format json)
  bridges=$(json 'print map { my $at = $_->{cidr} // $_->{address} // "no address"; my $about = $_->{comments} // ""; $about =~ s/\s+/ /g; "$_->{iface}\t$at $about\n" }
      sort { !!$b->{gateway} <=> !!$a->{gateway} || $a->{iface} cmp $b->{iface} } @{ decode_json($_) }' <<<"$all_bridges")
  [ -n "$bridges" ] || fail 'This host has no network bridge.'

  printf '\n  %sLet There Be%s\n' "$bold$accent" "$plain"
  line "${dim}Installs on \"$(hostname)\", Proxmox VE $version$plain"

  # Why a name does not do. Nothing: it does.
  bad_name() {
    if [[ ! $1 =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$ ]]; then
      echo 'A name has letters, digits and hyphens, at most 63, and no hyphen at the ends.'
    elif awk -F'\t' -v name="$1" 'tolower($1) == tolower(name) { found = 1 } END { exit !found }' <<<"$machines"; then
      echo "There is a machine \"$1\" already. If that is Let There Be, update it from its own page."
    fi
  }
  bad_address() {
    [ -z "$1" ] || [[ $1 =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}$ ]] || { echo 'It looks like 192.168.1.20/24, with the length at the end.' && return; }
    [ -z "$1" ] || ! ping -c 1 -W 1 "${1%/*}" >/dev/null 2>&1 || echo "Something answers at ${1%/*} already."
  }
  local wrong
  if [ -z "$yes" ]; then
    heading 'A few questions. Enter takes what stands in the brackets.'
    if [ -z "$name" ]; then
      while :; do
        ask name 'Name of the machine, also its hostname' let-there-be
        wrong=$(bad_name "$name")
        [ -n "$wrong" ] || break
        line "$red$wrong$plain"
      done
      echo
    fi
    if [ -z "$storage" ]; then
      if [ "$(wc -l <<<"$storages")" -gt 1 ]; then pick storage 'Where should its disk be?' "$storages"; fi
    fi
    if [ -z "$bridge" ]; then
      if [ "$(wc -l <<<"$bridges")" -gt 1 ]; then pick bridge 'Which network should it be in?' "$bridges"; fi
    fi
    if [ -z "$address" ]; then
      line 'It needs an address that stays the same, because everybody opens it there.'
      while :; do
        ask address 'Address, like 192.168.1.20/24' 'the router gives one'
        [ "$address" != 'the router gives one' ] || address=
        wrong=$(bad_address "$address")
        [ -n "$wrong" ] || break
        line "$red$wrong$plain"
      done
    fi
  fi
  name=${name:-let-there-be}
  storage=${storage:-$(head -1 <<<"$storages" | cut -f1)}
  bridge=${bridge:-$(head -1 <<<"$bridges" | cut -f1)}
  wrong=$(bad_name "$name")
  [ -z "$wrong" ] || fail "$wrong"
  grep -qxF -- "$storage" < <(cut -f1 <<<"$storages") || fail "\"$storage\" takes no disks of machines. There are: $(cut -f1 <<<"$storages" | paste -sd' ')."
  grep -qxF -- "$bridge" < <(cut -f1 <<<"$bridges") || fail "There is no bridge \"$bridge\". There are: $(cut -f1 <<<"$bridges" | paste -sd' ')."
  [ -n "$id" ] || id=$(pvesh get /cluster/nextid | tr -d '"')
  if [ -n "$address" ]; then
    gateway=$(BRIDGE=$bridge json 'print map { $_->{gateway} // "" } grep { $_->{iface} eq $ENV{BRIDGE} } @{ decode_json($_) }' <<<"$all_bridges")
    [ -n "$gateway" ] || gateway=$(ip -4 route show default | awk '{ print $3; exit }')
    [ -n "$gateway" ] || fail 'This host does not know its way out, so the new machine would not either.'
    wrong=$(bad_address "$address")
    [ -z "$wrong" ] || fail "$wrong"
  fi

  local may='changes only what it has made itself'
  [ "$scope" = own ] || may='may do everything on this host, as you can'
  heading 'This is what it will make'
  fact Machine "$name, number $id"
  fact Size "$cores cores, $memory MiB of memory, a disk of up to $size GiB"
  fact Disk "on $storage"
  fact Network "${address:-an address from the router}, on $bridge"
  fact Inside 'Debian 13 with Docker, and Let There Be'
  fact Access "a user let-there-be@pve with a key. It sees this host and $may"
  echo
  line 'Your other machines and their data are not touched.'
  echo
  if [ -z "$yes" ]; then
    ask yes 'Begin? y or n' n
    [[ $yes == [yYjJ]* ]] || fail 'Nothing was changed.'
  fi
  heading 'Installing'

  work=$(mktemp -d)
  if [ -n "$from" ]; then
    if [ ! -f "$from/install.sh" ] || [ ! -f "$from/image.tar" ]; then
      fail "$from needs install.sh and image.tar."
    fi
    cp "$from/install.sh" "$work/install.sh"
  else
    curl -fsSL --max-time 60 -o "$work/install.sh" "$releases/install.sh" || fail 'There is no release to install yet.'
  fi
  get_image

  step 'Making the machine'
  # Only for this installation. It is taken out again at the end.
  ssh-keygen -q -t ed25519 -N '' -C "$name" -f "$work/key"
  local ip=ip=dhcp dns
  [ -z "$address" ] || ip="ip=$address,gw=$gateway"
  dns=$(awk '$1 == "nameserver" { print $2; exit }' /etc/resolv.conf)
  made=$id
  qm create "$id" --name "$name" --machine q35 --cpu host --ostype l26 --cores "$cores" --memory "$memory" \
    --scsihw virtio-scsi-single --scsi0 "$storage:0,import-from=$disk,discard=on,ssd=1,iothread=1" \
    --scsi1 "$storage:cloudinit" --boot order=scsi0 --serial0 socket --agent 1 --onboot 1 --startup order=1 \
    --net0 "virtio,bridge=$bridge" --ipconfig0 "$ip" ${address:+${dns:+--nameserver "$dns"}} \
    --ciuser debian --sshkeys "$work/key.pub" --description 'Let There Be runs here.' >/dev/null
  qm disk resize "$id" scsi0 "${size}G" >/dev/null
  qm start "$id" >/dev/null
  # At once, so that nothing of what it says is lost.
  : >"$work/console"
  socat -u "UNIX-CONNECT:/var/run/qemu-server/$id.serial0" "CREATE:$work/console" 2>/dev/null &
  local listener=$!

  step 'Starting it for the first time'
  local at='' keys=''
  for _ in $(seq 180); do
    keys=$(console | sed -n '/BEGIN SSH HOST KEY KEYS/,/END SSH HOST KEY KEYS/p' | grep '^ssh-ed25519 ' | head -1) || true
    [ -z "$keys" ] || break
    sleep 1
  done
  kill "$listener" 2>/dev/null || true
  [ -n "$keys" ] || fail 'The machine did not start within three minutes.'
  # It says so itself in a table: | eth0 | True | 192.168.1.20 | 255.255.255.0 | global | ... |
  at=$(console | awk -F'|' '/ci-info/ && $3 ~ /True/ && $4 ~ /^ *[0-9.]+ *$/ && $6 ~ /global/ {
    gsub(/ /, "", $4); print $4; exit }') || true
  [ -n "$at" ] || fail 'The machine got no address. Give it a fixed one with --address.'
  # From its own console, so nobody in the network can pretend to be it.
  echo "$at $(cut -d' ' -f1,2 <<<"$keys")" >"$work/known"
  inside() {
    ssh -i "$work/key" -o UserKnownHostsFile="$work/known" -o StrictHostKeyChecking=yes -o BatchMode=yes \
      -o LogLevel=ERROR -o ConnectTimeout=5 "debian@$at" "$@"
  }
  for _ in $(seq 30); do
    inside true 2>/dev/null && break
    sleep 1
  done
  inside 'cloud-init status --wait >/dev/null' || true

  step 'Bringing Debian up to date'
  # Through this one the host reads its address, freezes it for backups, and lets you in without a key.
  inside 'sudo sh -c "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -qq -y qemu-guest-agent unattended-upgrades >/dev/null"' ||
    fail 'The machine cannot download anything from Debian.'
  # Debian starts it only with the next start of the machine, and the lines at the end need it now.
  inside sudo systemctl start qemu-guest-agent || true
  for _ in $(seq 20); do
    qm agent "$id" ping >/dev/null 2>&1 && break
    sleep 1
  done
  qm agent "$id" ping >/dev/null 2>&1 || fail 'This host cannot talk to the machine from inside (QEMU guest agent).'
  step 'Installing Docker and Let There Be'
  inside 'cat >install.sh' <"$work/install.sh"
  local options=(--origin "${origin:-https://$at:8443}")
  if [ -n "$from" ]; then
    inside 'cat >image.tar' <"$from/image.tar"
    options+=(--image-file image.tar)
  fi
  if ! inside sudo bash install.sh "${options[@]}" >"$work/said" 2>&1; then
    hush
    printf '\n' && tail -15 "$work/said" | sed '/setup code/d; s/^/    /' >&2
    fail 'Let There Be could not be installed in it. Above is what was said last.'
  fi

  step 'Connecting it with this host'
  inside sudo docker exec let-there-be cat deploy/add-proxmox-host.sh >"$work/add-host.sh"
  origin=$(inside sudo sed -n 's/^LET_THERE_BE_ORIGIN=//p' /srv/let-there-be/settings.env)
  # The same name as a line from its own page would give, so that connecting again replaces this key.
  report_to=$work/report asked=yes scope=$scope name=$(printf %s "${origin%/}" | sha256sum | cut -c1-8) \
    bash "$work/add-host.sh" >/dev/null
  pvesh set /pools/let-there-be --vms "$id" >/dev/null
  OWN=$id json 'my $all = decode_json($_); print encode_json({ %$all, own => $ENV{OWN} })' <"$work/report" |
    inside sudo let-there-be add-host >/dev/null || fail 'Let There Be does not reach this host.'

  # No key of ours stays behind, and nothing is set up a second time at the next start.
  inside 'sudo touch /etc/cloud/cloud-init.disabled && rm -f install.sh image.tar .ssh/authorized_keys'
  qm set "$id" --delete scsi1,sshkeys,ciuser >/dev/null
  made=
  finish

  heading 'Let There Be runs'
  fact Open "$bold$origin$plain"
  fact 'Your code' "$bold$(sed -n 's/.*setup code: *//p' "$work/said" | head -1)$plain"
  echo
  line 'The browser warns once, because the machine made its certificate itself.'
  [ -n "$address" ] || line "Tell your router to always give $at to this machine. Otherwise the address changes one day."

  heading 'Keep this'
  line 'Copy its master key somewhere else, not beside the backups. Without it no backup can be restored:'
  echo
  line "  ${accent}qm guest exec $id -- cat /srv/let-there-be/master.key$plain"
  echo
  line 'If you ever cannot get in, this makes a link to a new password:'
  echo
  line "  ${accent}qm guest exec $id -- let-there-be reset-access <name>$plain"
  echo
}

main "$@"
