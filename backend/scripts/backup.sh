#!/usr/bin/env bash
# Fabriklo database backup — pg_dump (custom format) via DIRECT_URL.
#
# Usage (from backend/):
#   npm run backup
#   BACKUP_DIR=/var/backups/fabriklo BACKUP_KEEP_DAYS=14 npm run backup
#
# DIRECT_URL is read from the environment, or from backend/.env when not
# exported. No secrets are hardcoded or printed. Requires pg_dump
# (PostgreSQL client tools) matching the server major version.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${DIRECT_URL:-}" ] && [ -f .env ]; then
  # Read only the DIRECT_URL line; never source the whole .env as code.
  DIRECT_URL="$(grep -E '^DIRECT_URL=' .env | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
  export DIRECT_URL
fi

if [ -z "${DIRECT_URL:-}" ]; then
  echo "DIRECT_URL is not set (env or backend/.env). Aborting." >&2
  exit 1
fi
if ! command -v pg_dump >/dev/null 2>&1; then
  echo "pg_dump not found. Install PostgreSQL client tools first." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/fabriklo-$STAMP.dump"

echo "Backing up to $OUT ..."
pg_dump "$DIRECT_URL" --format=custom --no-owner --no-privileges --file="$OUT"
echo "Done: $OUT ($(du -h "$OUT" | cut -f1))"

# Prune old dumps (local copies only; keep off-site copies separately).
if [ "$BACKUP_KEEP_DAYS" -gt 0 ] 2>/dev/null; then
  find "$BACKUP_DIR" -name 'fabriklo-*.dump' -type f -mtime +"$BACKUP_KEEP_DAYS" -delete
fi

# Restore (into an EMPTY database — test on a scratch DB first):
#   pg_restore --dbname="$DIRECT_URL" --no-owner --no-privileges --clean --if-exists "$OUT"
