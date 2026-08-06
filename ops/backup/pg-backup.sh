#!/usr/bin/env bash
#
# Nightly Postgres backup for the IPA production database.
#
# There was no backup of any kind for a live system taking Razorpay payments —
# the only historical dumps were taken by hand during incidents. This is the
# minimum that makes a bad migration survivable, given migrations are
# forward-only with no down path.
#
# Install (as the deploy user, on the droplet):
#
#   sudo mkdir -p /var/backups/ipa && sudo chown "$USER" /var/backups/ipa
#   crontab -e
#   # 02:30 IST daily — after the 00:15 lifecycle cron, before business hours
#   30 2 * * * /home/ashwin/ipa/ipa-back/ops/backup/pg-backup.sh >> /var/log/ipa/backup.log 2>&1
#
# Reads the same DB_* variables the app uses, from the app's .env.
#
# RESTORE (rehearse this before you need it):
#   gunzip -c /var/backups/ipa/ipa-YYYY-MM-DD.sql.gz | psql "$TARGET_URL"

set -euo pipefail

APP_DIR="${APP_DIR:-/home/ashwin/ipa/ipa-back}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/ipa}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

if [ -f "$APP_DIR/.env" ]; then
  # shellcheck disable=SC1091
  set -a; . "$APP_DIR/.env"; set +a
else
  echo "[backup] FATAL: no .env at $APP_DIR/.env" >&2
  exit 1
fi

: "${DB_HOST:?DB_HOST missing}"
: "${DB_NAME:?DB_NAME missing}"
: "${DB_USERNAME:?DB_USERNAME missing}"
: "${DB_PASSWORD:?DB_PASSWORD missing}"
DB_PORT="${DB_PORT:-5432}"

mkdir -p "$BACKUP_DIR"

STAMP="$(date +%F)"
TARGET="$BACKUP_DIR/ipa-$STAMP.sql.gz"
TMP="$TARGET.partial"

echo "[backup] $(date -Is) dumping $DB_NAME -> $TARGET"

# Write to .partial and rename only on success, so an interrupted run can never
# leave a truncated file that looks like a valid backup.
PGPASSWORD="$DB_PASSWORD" pg_dump \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --username="$DB_USERNAME" \
  --dbname="$DB_NAME" \
  --no-owner \
  --no-privileges \
  | gzip -9 > "$TMP"

mv "$TMP" "$TARGET"

SIZE="$(du -h "$TARGET" | cut -f1)"
echo "[backup] $(date -Is) wrote $TARGET ($SIZE)"

# A dump that is implausibly small usually means pg_dump failed past the pipe.
BYTES="$(stat -c%s "$TARGET" 2>/dev/null || stat -f%z "$TARGET")"
if [ "$BYTES" -lt 10240 ]; then
  echo "[backup] ERROR: $TARGET is only ${BYTES} bytes — treating as failed" >&2
  exit 1
fi

find "$BACKUP_DIR" -name 'ipa-*.sql.gz' -mtime "+$RETENTION_DAYS" -print -delete

echo "[backup] $(date -Is) done; retention ${RETENTION_DAYS}d"
