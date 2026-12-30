#!/usr/bin/env bash
# Puts Let There Be on a Proxmox VE host: in a small virtual machine of its own, and connected with the
# host, so that apps can be installed from the browser right away. For the shell of the host, as root.
#
#   install-on-proxmox.sh [options]
#
# --address  Its fixed address with the length, for example 192.168.1.20/24. Without: the router gives one.
# --scope    own (without it): it changes only machines that it has made. whole: everything on this host.
# --storage, --bridge, --id, --name   Without them: the storage with the most space, the first bridge of
#            this host, the next free number, let-there-be.
# --cores, --memory, --disk   2 cores, 2048 MiB, 40 GiB. The disk only takes what is really used.
# --origin   The address people will use, if it is another one.
# --yes      Asks nothing.
# --from     A folder with install.sh and image.tar, for a host that cannot reach the internet for them.
# shellcheck disable=SC2016 # what stands in single quotes here is Perl and awk
set -euo pipefail

releases=https://github.com/santiagotoro2023/let-there-be/releases/latest/download
images=https://cloud.debian.org/images/cloud/trixie/latest
image=debian-13-genericcloud-amd64.qcow2

work=
made=
fail() {
  echo >&2
  echo "$*" >&2
  exit 1
}
# Whatever goes wrong: nothing half made stays, and never anything that was there before.
tidy() {
  local code=$? user token
  if [ -n "$made" ] && [ "$code" -ne 0 ]; then
    echo "Removing the machine $made again, because it is not finished." >&2
    qm stop "$made" >/dev/null 2>&1 || true
    qm destroy "$made" --purge >/dev/null 2>&1 || echo "That did not work. Please delete it yourself." >&2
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
    echo 'Downloading Debian 13 ...'
    curl -fL --no-progress-meter -o "$folder/.$image" "$images/$image" || fail 'The download broke off.'
    (cd "$folder" && sha512sum --check --status <<<"${sum/ $image/ .$image}") ||
      { rm -f "$folder/.$image" && fail 'The download is damaged. Nothing was installed.'; }
    mv "$folder/.$image" "$folder/$image"
  fi
  disk=$folder/$image
}

main() {
  local address='' gateway='' scope=own storage='' bridge='' id='' name=let-there-be origin=''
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
  [[ -z $address || $address =~ ^[0-9.]+/[0-9]+$ ]] || fail '--address looks like 192.168.1.20/24.'

  local there
  there=$(pvesh get /cluster/resources --type vm --output-format json |
    NAME=$name json 'for (@{ decode_json($_) }) { print "$_->{vmid}\n" if ($_->{name} // "") eq $ENV{NAME} }' | head -1)
  [ -z "$there" ] || fail "There is a machine \"$name\" already, number $there. Update it from its own page, or choose another --name."

  [ -n "$id" ] || id=$(pvesh get /cluster/nextid | tr -d '"')
  [ -n "$storage" ] || storage=$(pvesh get "/nodes/$(hostname)/storage" --content images --enabled 1 --output-format json |
    json 'my @all = sort { $b->{avail} <=> $a->{avail} } grep { $_->{active} } @{ decode_json($_) }; print $all[0]{storage} // ""')
  [ -n "$storage" ] || fail 'No storage of this host takes the disks of machines.'
  local bridges
  bridges=$(pvesh get "/nodes/$(hostname)/network" --type any_bridge --output-format json)
  [ -n "$bridge" ] || bridge=$(json 'my @all = sort { $a->{iface} cmp $b->{iface} } @{ decode_json($_) };
    my ($way) = grep { $_->{gateway} } @all; print(($way // $all[0])->{iface} // "")' <<<"$bridges")
  [ -n "$bridge" ] || fail 'This host has no network bridge.'

  if [ -z "$yes" ] && [ -z "$address" ]; then
    echo 'Let There Be needs an address that stays the same, because everybody opens it there.'
    read -r -p 'Which one, for example 192.168.1.20/24? Empty: the router gives one. ' address </dev/tty || true
    [[ -z $address || $address =~ ^[0-9.]+/[0-9]+$ ]] || fail 'It looks like 192.168.1.20/24, with the length at the end.'
  fi
  if [ -n "$address" ]; then
    gateway=$(BRIDGE=$bridge json 'print map { $_->{gateway} // "" } grep { $_->{iface} eq $ENV{BRIDGE} } @{ decode_json($_) }' <<<"$bridges")
    [ -n "$gateway" ] || gateway=$(ip -4 route show default | awk '{ print $3; exit }')
    [ -n "$gateway" ] || fail 'This host does not know its way out, so the new machine would not either.'
    ! ping -c 1 -W 1 "${address%/*}" >/dev/null 2>&1 || fail "Something answers at ${address%/*} already. Choose another address."
  fi

  local may='changes only machines that it has made'
  [ "$scope" = own ] || may='may do everything on this host, as you can'
  cat <<TEXT

This installs Let There Be on "$(hostname)", Proxmox VE $version:

  - A virtual machine "$name", number $id: $cores cores, $memory MiB memory, up to $size GiB on "$storage".
  - Its address: ${address:-from the router}, on $bridge.
  - Debian 13 with Docker in it, and Let There Be.
  - A user "let-there-be@pve" with a key. With it Let There Be sees this host and $may.

Your other machines and their data are not touched.

TEXT
  if [ -z "$yes" ]; then
    read -r -p 'Go on? [y/N] ' yes </dev/tty || true
    [[ $yes == [yYjJ]* ]] || fail 'Nothing was changed.'
  fi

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

  echo 'Making the machine ...'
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

  echo 'Waiting until it has started ...'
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
  inside 'cat >install.sh' <"$work/install.sh"
  local options=(--origin "${origin:-https://$at:8443}")
  if [ -n "$from" ]; then
    inside 'cat >image.tar' <"$from/image.tar"
    options+=(--image-file image.tar)
  fi
  inside sudo bash install.sh "${options[@]}" | tee "$work/said" | sed '/^$/d; /^Let There Be runs/,$d' ||
    fail 'Let There Be could not be installed in it.'

  echo 'Connecting it with this host ...'
  inside sudo docker exec let-there-be cat deploy/add-proxmox-host.sh >"$work/add-host.sh"
  origin=$(inside sudo sed -n 's/^LET_THERE_BE_ORIGIN=//p' /srv/let-there-be/settings.env)
  # The same name as a line from its own page would give, so that connecting again replaces this key.
  report_to=$work/report asked=yes scope=$scope name=$(printf %s "${origin%/}" | sha256sum | cut -c1-8) \
    bash "$work/add-host.sh" | sed -n '/^Making/p'
  pvesh set /pools/let-there-be --vms "$id" >/dev/null
  OWN=$id json 'my $all = decode_json($_); print encode_json({ %$all, own => $ENV{OWN} })' <"$work/report" |
    inside sudo let-there-be add-host >/dev/null || fail 'Let There Be does not reach this host.'

  # No key of ours stays behind, and nothing is set up a second time at the next start.
  inside 'sudo touch /etc/cloud/cloud-init.disabled && rm -f install.sh image.tar .ssh/authorized_keys'
  qm set "$id" --delete scsi1,sshkeys,ciuser >/dev/null
  made=

  cat <<TEXT

Let There Be runs. Open $origin
$(grep -o 'setup code: .*' "$work/said" | sed 's/^/Your /')
The browser warns once, because the machine made its certificate itself.
TEXT
  [ -n "$address" ] || echo "Tell your router to always give $at to this machine, otherwise the address changes one day."
  cat <<TEXT

If you ever cannot get in, from this shell:  qm guest exec $id -- let-there-be reset-access <name>
Keep a copy of its master key somewhere else, not beside the backups. Without it no backup can be
restored. This shows it:                     qm guest exec $id -- cat /srv/let-there-be/master.key
TEXT
}

main "$@"
