#!/usr/bin/env bash
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
mode=${1:-}
case "$mode" in
  rehearse|reconcile) shift ;;
  *) echo 'Usage: bash run.sh rehearse|reconcile [arguments]' >&2; exit 1 ;;
esac
pinned=scripts/account-deletion-restore
migration=migrations/0034_authored_discovery_fingerprint.up.sql
(
  cd "$repo"
  printf '%s  %s\n' \
    9475bb03451c8034f386949fc9819c5940a40a373d2e76ab364efb769b2a8dde "$pinned/PACKAGE_SHA256SUMS" \
    b6f213d450736060b13fd3276b7eb86a58a784add35d2e41c111437375ca4195 "$migration" \
    12c30e70ba55c88b021eb96eefbc075ed5aff77a2a6b07eb33bec8d806cfefbb "${migration%.up.sql}.down.sql" | sha256sum --check --quiet
  sha256sum --check --quiet "$pinned/PACKAGE_SHA256SUMS"
)
overlay=$(mktemp -d)
trap 'rm -rf -- "$overlay"' EXIT
mkdir -p "$overlay/$pinned"
cp "$repo/$pinned/"{reconcile-local.mjs,reconcile-local.sql,rehearse-local.sh,fixture.sql} "$overlay/$pinned/"
ln -s "$repo/migrations" "$overlay/migrations"
mkdir -p "$overlay/scripts/account-deletion-authorization"
cp "$repo/scripts/account-deletion-authorization/case-record.mjs" "$overlay/scripts/account-deletion-authorization/"
ln -s "$repo/scripts/authoring-release-production" "$overlay/scripts/authoring-release-production"
ln -s "$here" "$overlay/scripts/authored-discovery-restore"
patch --batch --forward --fuzz=0 --quiet -d "$overlay" -p1 < "$here/compatibility.patch"
case "$mode" in
  rehearse) bash "$overlay/$pinned/rehearse-local.sh" "$@" ;;
  reconcile) node "$overlay/$pinned/reconcile-local.mjs" "$@" ;;
esac
