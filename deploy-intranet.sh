#!/usr/bin/env bash
# ==============================================================================
# DYPIU RECRUITMENT PORTAL — PRODUCTION INTRANET DEPLOYMENT SCRIPT
# ==============================================================================
# Target: https://intranet.dypiu.ac.in/recruitment/
# Frontend Web Root:    /var/www/recruitment/
# Backend Environment:  /opt/dypiu-recruitment/.env
# Persistent Uploads:   /var/lib/dypiu-recruitment/uploads/
# Backend Internal:     127.0.0.1:5000 (PM2: dypiu-recruitment-backend)
# ==============================================================================

set -Eeuo pipefail
umask 027

# Color formatting
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}======================================================${NC}"
echo -e "${BLUE}  DYPIU RECRUITMENT PORTAL — PRODUCTION DEPLOYMENT    ${NC}"
echo -e "${BLUE}  Target: https://intranet.dypiu.ac.in/recruitment/   ${NC}"
echo -e "${BLUE}======================================================${NC}"

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

PERSISTENT_ENV="/opt/dypiu-recruitment/.env"
WEB_ROOT="/var/www/recruitment"
UPLOAD_DIR="/var/lib/dypiu-recruitment/uploads"

BACKUP_DIR="${BACKUP_DIR:-/opt/dypiu-recruitment/backups}"

# 0. Pre-flight security checks (fail early, before anything on the server changes)
echo -e "\n${YELLOW}[0/7] Pre-flight checks...${NC}"
if [ "$(id -u)" = "0" ]; then
    echo -e "${RED}❌ Refusing to deploy as root. Run the runner under an unprivileged service account.${NC}"
    exit 1
fi
if [ -f "$PERSISTENT_ENV" ]; then
    MODE="$(stat -c '%a' "$PERSISTENT_ENV")"
    case "$MODE" in
        400|600) ;;
        *) echo -e "${YELLOW}⚠️ $PERSISTENT_ENV has mode $MODE; tightening to 600.${NC}"; chmod 600 "$PERSISTENT_ENV" ;;
    esac
    get_env() { grep -E "^$1=" "$PERSISTENT_ENV" | tail -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
    for VAR in DATABASE_URL JWT_SECRET; do
        [ -n "$(get_env $VAR)" ] || { echo -e "${RED}❌ $VAR is missing in $PERSISTENT_ENV${NC}"; exit 1; }
    done
    [ "$(get_env NODE_ENV)" = "production" ] || echo -e "${YELLOW}⚠️ NODE_ENV is not 'production' in $PERSISTENT_ENV (PM2 sets it, but check.)${NC}"
    JWT_LEN="$(get_env JWT_SECRET | wc -c)"
    if [ "$JWT_LEN" -lt 33 ]; then
        echo -e "${RED}❌ JWT_SECRET must be at least 32 characters.${NC}"; exit 1
    fi
    case "$(get_env JWT_SECRET)" in
        *change*|*secret*|*example*|*password*) echo -e "${RED}❌ JWT_SECRET looks like a placeholder.${NC}"; exit 1 ;;
    esac
    [ -n "$(get_env AUDIT_SECRET)" ] || echo -e "${YELLOW}⚠️ AUDIT_SECRET is not set: audit signatures depend on JWT_SECRET. Set it once and never change it.${NC}"
    [ -n "$(get_env TRUST_PROXY)" ] || echo -e "${YELLOW}⚠️ TRUST_PROXY is not set; client IPs in the audit log may be wrong behind nginx.${NC}"
    [ -n "$(get_env REQUIRE_STAFF_2FA)" ] || echo -e "${YELLOW}⚠️ REQUIRE_STAFF_2FA is not set (all|privileged recommended for production).${NC}"
fi

# 1. Verify Backend Environment File
echo -e "\n${YELLOW}[1/7] Verifying backend environment configuration...${NC}"
if [ -f "$PERSISTENT_ENV" ]; then
    echo -e "${GREEN}✓ Found persistent environment at $PERSISTENT_ENV${NC}"
    cp "$PERSISTENT_ENV" "$PROJECT_DIR/backend/.env"
elif [ -f "$PROJECT_DIR/backend/.env" ]; then
    echo -e "${YELLOW}⚠️ $PERSISTENT_ENV not found, using existing $PROJECT_DIR/backend/.env${NC}"
else
    echo -e "${RED}❌ FATAL: Persistent environment file not found at $PERSISTENT_ENV${NC}"
    echo -e "${RED}Please create /opt/dypiu-recruitment/.env with production secrets before deploying.${NC}"
    exit 1
fi

# 2. Install Dependencies
echo -e "\n${YELLOW}[2/7] Installing dependencies...${NC}"
cd "$PROJECT_DIR"
npm install --include=dev --no-audit --no-fund

# Exact, lockfile-pinned installs for the apps themselves
cd "$PROJECT_DIR/backend"
npm ci --include=dev --no-audit --no-fund

cd "$PROJECT_DIR/frontend"
npm ci --include=dev --no-audit --no-fund

# Refuse to ship known high/critical vulnerabilities in production dependencies
echo "Scanning production dependencies..."
(cd "$PROJECT_DIR/backend" && npm audit --omit=dev --audit-level=high)
(cd "$PROJECT_DIR/frontend" && npm audit --omit=dev --audit-level=high)

# 2b. Tests and a trial build run BEFORE the database or live site is touched
echo -e "\n${YELLOW}[3/7] Running automated tests and build check...${NC}"
cd "$PROJECT_DIR/backend"
npx prisma generate --schema=../prisma/schema.prisma
npx prisma validate --schema=../prisma/schema.prisma
# The tests must never see production settings (mail provider, database, secrets): they would send
# real e-mail and behave differently from CI. Hide the real .env and run with a clean environment.
mv "$PROJECT_DIR/backend/.env" "$PROJECT_DIR/backend/.env.deploy-hold"
trap 'mv -f "$PROJECT_DIR/backend/.env.deploy-hold" "$PROJECT_DIR/backend/.env" 2>/dev/null || true' EXIT
env -i PATH="$PATH" HOME="$HOME" NODE_ENV=test \
    JWT_SECRET="deploy-test-secret-0123456789-0123456789-abcdef" \
    npm test
mv -f "$PROJECT_DIR/backend/.env.deploy-hold" "$PROJECT_DIR/backend/.env"
trap - EXIT
cd "$PROJECT_DIR/frontend"
VITE_API_URL="/recruitment/api" npm run build

# 3. Prisma Generate, Migrate Deploy & Seed
echo -e "\n${YELLOW}[4/7] Database backup, migrations and seed...${NC}"
cd "$PROJECT_DIR/backend"

# Back the database up first: migrations are forward-only, this is the way back.
if command -v pg_dump &> /dev/null; then
    mkdir -p "$BACKUP_DIR" || { echo -e "${RED}❌ Cannot create backup folder $BACKUP_DIR${NC}"; exit 1; }
    chmod 700 "$BACKUP_DIR" || true
    STAMP="$(date +%Y%m%d-%H%M%S)"
    DB_URL="$(grep -E '^DATABASE_URL=' "$PROJECT_DIR/backend/.env" | tail -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e 's/?schema=.*$//')"
    if pg_dump "$DB_URL" --format=custom --file="$BACKUP_DIR/pre-deploy-$STAMP.dump"; then
        chmod 600 "$BACKUP_DIR/pre-deploy-$STAMP.dump" || true
        echo -e "${GREEN}✓ Database backup written to $BACKUP_DIR/pre-deploy-$STAMP.dump${NC}"
        # Keep the 14 most recent backups
        ls -1t "$BACKUP_DIR"/pre-deploy-*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f
    else
        echo -e "${RED}❌ Database backup failed; refusing to migrate.${NC}"
        exit 1
    fi
else
    echo -e "${RED}❌ pg_dump is not installed on this server; refusing to migrate without a backup.${NC}"
    echo -e "${RED}   Install postgresql-client, or set SKIP_DB_BACKUP=1 on the runner to override (not recommended).${NC}"
    [ "${SKIP_DB_BACKUP:-0}" = "1" ] || exit 1
fi

echo "Pending migrations:"
npx prisma migrate status --schema=../prisma/schema.prisma || true
# Applies every migration in prisma/migrations that has not run yet
# (including 20261101000000_recruitment_workflow: approvals, offers, 2FA, rubrics, ...).
npx prisma migrate deploy --schema=../prisma/schema.prisma
node src/seed.js

# 4. Verify Frontend SPA Build for /recruitment/ Sub-Path (built in step 3/7)
echo -e "\n${YELLOW}[5/7] Verifying Frontend React SPA build...${NC}"
cd "$PROJECT_DIR/frontend"
if [ ! -f "$PROJECT_DIR/frontend/dist/index.html" ]; then
    export VITE_API_URL="/recruitment/api"
    npm run build
fi

# 5. Ensure Directories & Deploy Frontend Static Files
echo -e "\n${YELLOW}[6/7] Deploying frontend static build to $WEB_ROOT...${NC}"
mkdir -p "$WEB_ROOT" 2>/dev/null || sudo -n mkdir -p "$WEB_ROOT" || true
mkdir -p "$UPLOAD_DIR" 2>/dev/null || sudo -n mkdir -p "$UPLOAD_DIR" || true
chmod 750 "$UPLOAD_DIR" 2>/dev/null || true
chmod 600 "$PROJECT_DIR/backend/.env" 2>/dev/null || true

if rsync -av --delete --chmod=D755,F644 "$PROJECT_DIR/frontend/dist/" "$WEB_ROOT/" 2>/dev/null; then
    echo -e "${GREEN}✓ Frontend copied to $WEB_ROOT${NC}"
else
    sudo -n rsync -av --delete --chmod=D755,F644 "$PROJECT_DIR/frontend/dist/" "$WEB_ROOT/" || {
        echo -e "${RED}❌ Could not copy files to $WEB_ROOT. Check permissions.${NC}"
        exit 1
    }
fi

chmod -R u=rwX,go=rX "$WEB_ROOT" 2>/dev/null || sudo -n chmod -R u=rwX,go=rX "$WEB_ROOT" || true
INDEX_MODE="$(stat -c '%a' "$WEB_ROOT/index.html" 2>/dev/null || echo 000)"
case "$INDEX_MODE" in
    *4|*5|*6|*7) ;;
    *) echo -e "${RED}❌ $WEB_ROOT/index.html is not world-readable (mode $INDEX_MODE); nginx would answer 403.${NC}"; exit 1 ;;
esac

# 6. Reload Backend PM2 Process
echo -e "\n${YELLOW}[7/7] Reloading backend service via PM2...${NC}"
cd "$PROJECT_DIR"
if command -v pm2 &> /dev/null; then
    pm2 reload ecosystem.config.js --env production || pm2 start ecosystem.config.js --env production
    pm2 save || true
    echo -e "${GREEN}✓ PM2 service dypiu-recruitment-backend reloaded.${NC}"

    echo "Waiting for backend service to become healthy on port 5000..."
    for i in {1..20}; do
        if curl -s http://127.0.0.1:5000/api/health | grep -q '"status":"ok"'; then
            echo -e "${GREEN}✓ Backend is healthy and listening on port 5000.${NC}"
            HEALTHY=1
            break
        fi
        sleep 1
    done
    if [ "${HEALTHY:-0}" != "1" ]; then
        echo -e "${RED}❌ Backend did not become healthy.${NC}"
        pm2 logs dypiu-recruitment-backend --lines 40 --nostream || true
        exit 1
    fi
else
    echo -e "${YELLOW}⚠️ PM2 not found in PATH. Please reload backend manually.${NC}"
fi

echo -e "\n${GREEN}======================================================${NC}"
echo -e "${GREEN} ✅ INTRANET DEPLOYMENT COMPLETED!                     ${NC}"
echo -e "${GREEN} Portal URL: https://intranet.dypiu.ac.in/recruitment/ ${NC}"
echo -e "${GREEN}======================================================${NC}"
