#!/bin/bash
# Fabriklo backend deploy for cPanel shared hosting (CloudLinux
# NodeJS Selector + Passenger). Triggered by .cpanel.yml on
# "Update from Remote", or run by hand:  bash backend/deploy-cpanel.sh
#
# What it does:
#   1. Activates the Node.js virtualenv created by Setup Node.js App
#      (~/nodevenv/<app-root>/<version>/bin/activate), any version.
#   2. Installs dependencies with npm ci (never rewrites the lock
#      file, so the git tree stays clean for cPanel) INCLUDING dev
#      (tsc + Prisma CLI are needed to build/migrate) but WITHOUT
#      optional deps — the ML cutout
#      package is far too heavy for shared hosting; the corner-colour
#      cutout fallback in src/lib/cutout.ts is used instead.
#   3. prisma generate + TypeScript build (dist/).
#   4. prisma migrate deploy, if DATABASE_URL is available (from
#      backend/.env — create it in File Manager, never commit it).
#   5. Prunes dev dependencies again to save disk (4 GB plan).
#   6. Touches tmp/restart.txt so Passenger restarts the app.
set -e

cd "$(dirname "$0")"
APP_DIR="$(pwd)"
echo "== Fabriklo backend deploy: $APP_DIR"

# 0. Materialise package.json from the tracked template. The
#    CloudLinux Node selector rewrites backend/package.json on the
#    server (observed: size differs from the committed file within
#    a minute of every pull), which made the git tree dirty and
#    cPanel refused to deploy. So package.json is gitignored and
#    package.cpanel.json is the tracked source of truth.
cp package.cpanel.json package.json
echo "== package.json restored from package.cpanel.json"

# 1. Node virtualenv (CloudLinux NodeJS Selector). App root is
#    fabriklo-web/backend, so the venv lives under
#    ~/nodevenv/fabriklo-web/backend/<node-version>/.
ACTIVATE=""
for candidate in "$HOME"/nodevenv/fabriklo-web/backend/*/bin/activate; do
  [ -f "$candidate" ] && ACTIVATE="$candidate"
done
if [ -n "$ACTIVATE" ]; then
  echo "== Activating Node virtualenv: $ACTIVATE"
  # shellcheck disable=SC1090
  . "$ACTIVATE"
else
  echo "== No nodevenv found (Setup Node.js App not created yet?) — using system node/npm if present"
fi
node -v
npm -v

# Read DATABASE_URL / DIRECT_URL from backend/.env for the migration
# step. The running app reads the same file via dotenv; cPanel
# selector env vars do NOT reach this deploy shell, which is why the
# .env file is required. Parse only these two lines instead of
# sourcing the whole file: other values (e.g. ADMIN_NAME with a
# space) are valid dotenv but would break a shell source.
if [ -f .env ]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | tail -1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
  DIRECT_URL="$(grep -E '^DIRECT_URL=' .env | tail -1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
  export DATABASE_URL DIRECT_URL
fi

# 2. Install (dev included for build tools, optional excluded).
#    npm ci, NOT npm install: ci installs exactly what the committed
#    package-lock.json says and never rewrites package.json/lock.
#    A rewritten lock file makes the git tree dirty, and cPanel then
#    refuses to deploy ("No uncommitted changes" requirement).
#    CloudLinux makes backend/node_modules a symlink into the venv;
#    npm ci would delete through that symlink and empty the venv, so
#    remove the link first, install into a real folder, and put the
#    symlink layout back at the end (step 5b).
NM_TARGET=""
if [ -L node_modules ]; then
  NM_TARGET="$(readlink node_modules)"
  case "$NM_TARGET" in
    /*) ;;
    *) NM_TARGET="$APP_DIR/$NM_TARGET" ;;
  esac
  echo "== node_modules is a symlink to $NM_TARGET — removing link for npm ci"
  rm node_modules
fi
echo "== npm ci"
npm ci --include=dev --omit=optional --no-audit --no-fund

# 3. Prisma client + build.
echo "== prisma generate"
npx prisma generate
echo "== build (tsc -> dist/)"
npm run build

# 4. Migrations, only when a database is configured.
if [ -n "${DATABASE_URL:-}" ]; then
  echo "== prisma migrate deploy"
  npx prisma migrate deploy
else
  echo "!! DATABASE_URL not set (backend/.env missing?) — skipping migrations."
  echo "!! The app will refuse to start in production until .env is created."
fi

# 5. Drop dev dependencies again (disk is tight on shared hosting).
#    --package-lock=false so prune cannot rewrite the committed lock
#    file and dirty the git tree (cPanel would block the next deploy).
echo "== npm prune (dev dependencies)"
npm prune --omit=dev --omit=optional --package-lock=false --no-audit --no-fund || true

# 5b. Restore the CloudLinux symlink layout: move the installed
#     modules into the venv target and link node_modules back to it,
#     so Setup Node.js App keeps seeing the layout it created.
if [ -n "$NM_TARGET" ] && [ -d node_modules ]; then
  echo "== Restoring node_modules symlink -> $NM_TARGET"
  mkdir -p "$(dirname "$NM_TARGET")"
  rm -rf "$NM_TARGET"
  mv node_modules "$NM_TARGET"
  ln -s "$NM_TARGET" node_modules
fi

# 6. Restart Passenger.
mkdir -p tmp
touch tmp/restart.txt
echo "== Done. Passenger restart requested (tmp/restart.txt)."
