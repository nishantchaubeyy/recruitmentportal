#!/usr/bin/env bash
# ==============================================================================
# Wipe ALL recruitment data except one staff account. Run by hand, on the server.
# It is NOT part of the deploy and nothing calls it automatically.
#
#   ./scripts/wipe-test-data.sh --keep-admin "admin@dypiu.edu,other@example.com" [--wipe-audit]   (comma-separated; first one is the seed admin)
#
# Takes a database backup first, asks you to type WIPE, then removes the data in one
# transaction (all or nothing) and clears the uploaded files.
# ==============================================================================
set -Eeuo pipefail

ENV_FILE="${ENV_FILE:-/opt/dypiu-recruitment/.env}"
BACKUP_DIR="${BACKUP_DIR:-/opt/dypiu-recruitment/backups}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

KEEP=""
WIPE_AUDIT=0
while [ $# -gt 0 ]; do
  case "$1" in
    --keep-admin) KEEP="${2:-}"; shift 2 ;;
    --wipe-audit) WIPE_AUDIT=1; shift ;;
    *) echo "Unknown option: $1"; exit 2 ;;
  esac
done
[ -n "$KEEP" ] || { echo "Usage: $0 --keep-admin <email[,email...]> [--wipe-audit]"; exit 2; }
[ -f "$ENV_FILE" ] || { echo "Environment file not found: $ENV_FILE"; exit 1; }
command -v psql >/dev/null && command -v pg_dump >/dev/null || { echo "psql and pg_dump are required."; exit 1; }

get_env() { grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
DB_URL="$(get_env DATABASE_URL | sed -e 's/?schema=.*$//')"
UPLOAD_DIR="$(get_env UPLOAD_DIR)"
[ -n "$DB_URL" ] || { echo "DATABASE_URL is missing in $ENV_FILE"; exit 1; }

# The deploy runs the seed, which recreates the default administrator if it is missing.
SEED_EMAIL="$(get_env SEED_ADMIN_EMAIL)"; SEED_EMAIL="${SEED_EMAIL:-admin@dypiu.edu}"
FIRST_KEEP="${KEEP%%,*}"
if [ "$(echo "$SEED_EMAIL" | tr 'A-Z' 'a-z')" != "$(echo "$FIRST_KEEP" | tr 'A-Z' 'a-z')" ]; then
  echo "SEED_ADMIN_EMAIL in $ENV_FILE is '$SEED_EMAIL', not '$FIRST_KEEP' (the first kept account)."
  echo "Set SEED_ADMIN_EMAIL=$FIRST_KEEP there first, otherwise the next deploy's seed step will fail or add a second admin."
  exit 1
fi

echo "Database : $(echo "$DB_URL" | sed -E 's#://[^@]*@#://***@#') (credentials hidden)"
echo "Keep     : $KEEP"
echo "Audit log: $([ "$WIPE_AUDIT" = 1 ] && echo 'WILL BE ERASED' || echo 'kept')"
echo "Uploads  : ${UPLOAD_DIR:-<not set, files will not be touched>}"
echo
echo "This permanently deletes every vacancy, applicant, application, interview, offer and"
echo "notification, and every staff account except: $KEEP"
read -r -p "Type WIPE to continue: " CONFIRM
[ "$CONFIRM" = "WIPE" ] || { echo "Cancelled. Nothing was changed."; exit 1; }

mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
BACKUP="$BACKUP_DIR/before-wipe-$(date +%Y%m%d-%H%M%S).dump"
pg_dump "$DB_URL" --format=custom --file="$BACKUP"
chmod 600 "$BACKUP"
echo "Backup written: $BACKUP"

psql "$DB_URL" -v keep="$KEEP" -v wipe_audit="$WIPE_AUDIT" -f "$HERE/wipe-test-data.sql"

# Uploaded files (resumes, documents, posters) belong to the deleted records.
if [ -n "$UPLOAD_DIR" ] && [ -d "$UPLOAD_DIR" ] && [ "$(echo "$UPLOAD_DIR" | awk -F/ '{print NF}')" -ge 4 ]; then
  # School advertisement posters belong to records that are kept, so the posters folder stays.
  find "$UPLOAD_DIR" -mindepth 1 -maxdepth 1 ! -name posters -exec rm -rf {} +
  echo "Uploaded files removed from $UPLOAD_DIR (posters folder kept)"
else
  echo "Uploads not touched (UPLOAD_DIR missing or too short to be safe): ${UPLOAD_DIR:-unset}"
fi

if command -v pm2 >/dev/null; then pm2 restart dypiu-recruitment-backend --update-env >/dev/null && echo "Backend restarted."; fi
echo "Done. To undo: pg_restore --clean --if-exists -d \"<database url>\" $BACKUP"
