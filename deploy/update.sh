#!/usr/bin/env bash
# Updates Let There Be, and goes back by itself if the new version does not come up.
#
#   update.sh <version>        a release, for example 1.2.3
#   update.sh --image <image>  an image of your own, which nobody has signed
#   update.sh --requested      what an owner has asked for in the app (let-there-be-update.path)
set -euo pipefail

repository=ghcr.io/santiagotoro2023/let-there-be
source=https://github.com/santiagotoro2023/let-there-be
name=let-there-be
files=(compose.yaml let-there-be update.sh let-there-be-update.path let-there-be-update.service)
# Long enough for a slow disk and a large database.
patience=180
wanted=

# The page in the app reads this. The folder belongs to root and the container can only read it.
# What the container can write into is never written to from here: a link there could lead anywhere.
report() {
  printf '{"state":"%s","version":"%s","problem":"%s","at":"%s"}\n' \
    "$1" "$wanted" "${2:-}" "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)" >updates/.status
  mv updates/.status updates/status.json
}

fail() {
  report failed "$1"
  echo "$2" >&2
  exit 1
}

version_of() {
  docker run --rm --network none --read-only --entrypoint node "$1" -p 'require("/app/package.json").version'
}

is_newer() {
  [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -1)" = "$1" ]
}

# Starts what the file `image` names, and waits until it answers.
starts() {
  IMAGE=$(<image) docker compose up --detach --quiet-pull || return 1
  local end=$((SECONDS + patience)) state restarts
  while [ $SECONDS -lt $end ]; do
    read -r state restarts < <(docker inspect --format '{{.State.Health.Status}} {{.RestartCount}}' "$name")
    [ "$state" = healthy ] && return 0
    # It does not hang, it falls over again and again.
    [ "$restarts" -ge 3 ] && return 1
    sleep 1
  done
  return 1
}

# Gives back the image by its content, after checking who has built it.
signed_release() {
  local version=$1 image
  docker pull --quiet "$repository:$version" >&2 ||
    fail download "Version $version could not be downloaded. Nothing has changed."
  image=$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$repository:$version")
  image=$(grep --max-count 1 "^$repository@sha256:" <<<"$image") ||
    fail download "Version $version has no checksum. Nothing has changed."
  cosign verify "$image" >/dev/null \
    --certificate-identity "$source/.github/workflows/release.yml@refs/tags/v$version" \
    --certificate-oidc-issuer https://token.actions.githubusercontent.com ||
    fail signature "Version $version is not signed by the project. Nothing has changed."
  echo "$image"
}

go_back() {
  echo 'The new version did not come up. Going back.' >&2
  docker logs --tail 20 "$name" >&2 || true
  mv image failed-image
  cp previous/* .
  if starts; then
    # It had not touched the data yet.
    fail start "Version $wanted did not start. The one from before runs again, with all its data."
  fi
  ./let-there-be restore "$1" >&2 || true
  if starts; then
    fail start "Version $wanted did not start. The one from before runs again, with the backup $1."
  fi
  fail stuck "Neither version starts. Your data is in backup/$1. Look at: let-there-be logs"
}

main() {
  cd "$(dirname "$(readlink -f "$0")")"
  exec 9>.update.lock
  flock --nonblock 9 || {
    echo 'An update is running already.' >&2
    exit 1
  }

  local image backup before
  before=$(version_of "$(<image)")
  case ${1:-} in
    --requested)
      # Written by the container, so it is only believed if it looks exactly like a version.
      [ ! -f request/version ] || [ -L request/version ] ||
        wanted=$(timeout 5 head --bytes 32 request/version | tr --delete '\n\0')
      rm --recursive --force request/version
      ;;
    --image)
      image=${2:?Which image?}
      wanted=$(version_of "$image")
      ;;
    *) wanted=${1:-} ;;
  esac
  if ! [[ $wanted =~ ^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$ ]]; then
    wanted=
    fail version 'Which version? For example: let-there-be update 1.2.3'
  fi
  # An old version has old holes, and would not understand the data. `restore` is the way back.
  if [ -z "${image:-}" ] && ! is_newer "$wanted" "$before"; then
    fail version "Version $before runs here, and $wanted is not newer."
  fi

  report running
  [ -n "${image:-}" ] || image=$(signed_release "$wanted") || exit 1

  backup=$(./let-there-be backup update | tail -1)
  [[ $backup =~ ^[0-9TZ-]+$ ]] || fail backup 'The backup could not be made. Nothing has changed.'
  echo "Backup: $backup"

  rm --recursive --force previous next
  mkdir --mode 700 previous next
  cp image "${files[@]}" previous/
  local box
  box=$(docker create "$image")
  docker cp --quiet "$box:/app/deploy/." next/
  docker rm "$box" >/dev/null
  local file
  for file in "${files[@]}"; do
    # Exchanged, not overwritten: bash still reads the old one.
    mv "next/$file" "$file"
  done
  echo "$image" >next/image
  mv next/image image
  rm --recursive next

  starts || go_back "$backup"
  report 'done'
  echo "Version $wanted runs. The one before was $before."
  [ ! -d /run/systemd/system ] || [ "$(id -u)" -ne 0 ] || systemctl daemon-reload
  # This one and the one before stay, everything older goes.
  docker image ls --no-trunc --format '{{.ID}}' "$repository" | sort -u |
    grep --invert-match --fixed-strings \
      --regexp "$(docker image inspect --format '{{.ID}}' "$(<image)")" \
      --regexp "$(docker image inspect --format '{{.ID}}' "$(<previous/image)")" |
    xargs --no-run-if-empty docker image rm >/dev/null || true
}

main "$@"
exit
