#!/bin/sh
set -eu

snapshot=${1:?usage: restore-drill.sh <snapshot-id> <empty-destination>}
destination=${2:?usage: restore-drill.sh <snapshot-id> <empty-destination>}
if [ -e "$destination" ] && [ "$(find "$destination" -mindepth 1 -maxdepth 1 -print -quit)" ]; then
  echo "Destination must be empty: $destination" >&2
  exit 1
fi
mkdir -p "$destination"
restic restore "$snapshot" --target "$destination"
dump_root=$(find "$destination" -type d -name 'pantry-backup.*' -print -quit)
if [ -z "$dump_root" ]; then
  echo "No database dump directory found in restored snapshot" >&2
  exit 1
fi
(
  cd "$dump_root"
  sha256sum --check SHA256SUMS
  for dump in ./*.dump; do
    pg_restore --list "$dump" >/dev/null
  done
)
echo "Database dump checks passed. Complete an isolated PostgreSQL restore, verify application data and settings, and record the result before accepting the drill."
