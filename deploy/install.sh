#!/usr/bin/env bash
# Installs Let There Be on a fresh Debian 13. Running it again is safe: it keeps everything that is
# there and only adds what is missing.
#
#   install.sh [--origin https://home.example.com] [--image <image>] [--image-file <file>]
#
# --origin  The address people will use. Without it: the address of this machine, on port 8443.
# --image   An image of your own, which nobody has signed. Without it: the newest release.
# --image-file   The same, from a file that `docker save` has written.
set -euo pipefail

folder=/srv/let-there-be
repository=ghcr.io/santiagotoro2023/let-there-be
source=https://github.com/santiagotoro2023/let-there-be
# The number of the user in the image.
user=10001

fail() {
  echo "$*" >&2
  exit 1
}

newest_release() {
  local image
  docker pull --quiet "$repository:latest" >&2 || fail 'The image could not be downloaded.'
  image=$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$repository:latest")
  image=$(grep --max-count 1 "^$repository@sha256:" <<<"$image") || fail 'The image has no checksum.'
  cosign verify "$image" >/dev/null \
    --certificate-identity-regexp "^$source/\.github/workflows/release\.yml@refs/tags/v[0-9.]+$" \
    --certificate-oidc-issuer https://token.actions.githubusercontent.com ||
    fail 'The image is not signed by the project. Nothing was installed.'
  echo "$image"
}

main() {
  local origin='' image='' file=''
  while [ $# -gt 0 ]; do
    case $1 in
      --origin) origin=${2:?Which address?} ;;
      --image) image=${2:?Which image?} ;;
      --image-file) file=${2:?Which file?} ;;
      *) fail "Unknown: $1. There are --origin, --image and --image-file." ;;
    esac
    shift 2
  done

  [ "$(id -u)" -eq 0 ] || fail 'Run this as root, for example with sudo.'
  # shellcheck source=/dev/null
  [ "$(. /etc/os-release && echo "$ID $VERSION_ID")" = 'debian 13' ] || fail 'This needs Debian 13.'
  [ -d /run/systemd/system ] || fail 'This needs systemd.'

  echo 'Installing Docker from Debian ...'
  export DEBIAN_FRONTEND=noninteractive
  apt-get update --quiet=2
  apt-get install --quiet=2 --yes --no-install-recommends \
    ca-certificates cosign curl docker-cli docker-compose docker.io iproute2 openssl >/dev/null
  systemctl enable --quiet --now docker

  # A second run keeps the version that is there. `let-there-be update` changes it.
  if [ -f "$folder/image" ]; then
    image=$(<"$folder/image")
  elif [ -n "$file" ]; then
    image=$(docker load --quiet --input "$file" | sed --quiet 's/^Loaded image: //p' | head -1)
    [ -n "$image" ] || fail "There is no image with a name in $file."
  elif [ -z "$image" ]; then
    echo 'Downloading the newest release ...'
    image=$(newest_release)
  fi

  echo "Setting up $folder ..."
  install --directory --mode 755 "$folder" "$folder/updates"
  # The container may write into these three and nowhere else.
  install --directory --mode 700 --owner "$user" --group "$user" \
    "$folder/data" "$folder/backup" "$folder/request"
  local box
  box=$(docker create "$image")
  docker cp --quiet "$box:/app/deploy/." "$folder/new"
  docker rm "$box" >/dev/null
  (
    cd "$folder/new"
    install --mode 755 let-there-be update.sh "$folder"
    install --mode 644 compose.yaml let-there-be-update.path let-there-be-update.service "$folder"
  )
  rm --recursive "$folder/new"
  echo "$image" >"$folder/image"

  if [ ! -f "$folder/master.key" ]; then
    # Complete before it has its name. A key that is half there would be a different one.
    (umask 077 && openssl rand -base64 32 >"$folder/.master.key")
    chown "$user:$user" "$folder/.master.key"
    mv "$folder/.master.key" "$folder/master.key"
  fi
  if [ ! -f "$folder/settings.env" ]; then
    if [ -z "$origin" ]; then
      local address
      address=$(ip -4 route get 192.0.2.1 | sed --quiet 's/.* src \([0-9.]*\).*/\1/p')
      [ -n "$address" ] || fail 'This machine has no address yet. Say one with --origin.'
      origin=https://$address:8443
    fi
    cat >"$folder/settings.env" <<TEXT
# After a change: let-there-be start
# The address people use.
LET_THERE_BE_ORIGIN=$origin
# The address of NGINX, once it stands in front of this app.
#LET_THERE_BE_TRUSTED_PROXY=10.0.0.2
TZ=$(timedatectl show --property Timezone --value 2>/dev/null || echo UTC)
TEXT
  fi

  ln --symbolic --force "$folder/let-there-be" /usr/local/bin/let-there-be
  systemctl link --quiet --force "$folder/let-there-be-update.service"
  systemctl enable --quiet --force --now "$folder/let-there-be-update.path"

  echo 'Starting ...'
  local said
  said=$(let-there-be start --quiet-pull --wait --wait-timeout 180 2>&1) || {
    echo "$said" >&2
    docker logs --tail 20 let-there-be >&2 || true
    fail 'It did not start. The lines above say why.'
  }

  echo
  local code
  code=$(docker logs let-there-be 2>&1 | grep --only-matching 'setup code: [A-Z0-9]*' | tail -1) || true
  echo "Let There Be runs at $(sed --quiet 's/^LET_THERE_BE_ORIGIN=//p' "$folder/settings.env")"
  if [ -n "$code" ]; then
    echo "Your $code"
    echo 'The browser warns once, because this machine made its certificate itself.'
  fi
  cat <<TEXT

Keep a copy of $folder/master.key somewhere else, not beside the backups.
Without it no backup can be restored.
TEXT
}

main "$@"
