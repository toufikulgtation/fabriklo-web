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
#      (Prisma CLI is needed to migrate) but WITHOUT optional deps —
#      the ML cutout package is far too heavy for shared hosting; the
#      corner-colour cutout fallback in src/lib/cutout.ts is used.
#   3. Installs the COMMITTED Prisma client (generated/prisma-client/)
#      into node_modules/.prisma/client and downloads the rhel query
#      engines (binaries.prisma.sh, sha256-verified, cached in
#      generated/.engines-cache/ so repeat deploys skip the download).
#      There is NO `prisma generate` and NO TypeScript build on the
#      server: generate OOMs under the CloudLinux LVE virtual-memory
#      limit (4 GB) even with a small heap, so the generated client
#      and the compiled dist/ are built off-server and committed.
#      After changing prisma/schema.prisma or backend/src, regenerate
#      + rebuild off-server and commit generated/ and dist/ together.
#   4. prisma migrate deploy, if DATABASE_URL is available (from
#      backend/.env — create it in File Manager, never commit it).
#      A migration failure is logged loudly but does not block the
#      restart, so the app can still boot and /health can answer;
#      check the deploy log and run the migration SQL in Supabase
#      if this step fails.
#   5. Prunes dev dependencies again to save disk (4 GB plan).
#   6. Touches tmp/restart.txt so Passenger restarts the app.
#   7. On exit (success OR failure) restores any tracked file the
#      deploy touched, so the git tree is clean afterwards and
#      cPanel keeps the Deploy button enabled for the next deploy.
set -e

cd "$(dirname "$0")"
APP_DIR="$(pwd)"
echo "== Fabriklo backend deploy: $APP_DIR"

# 0. Materialise package.json + package-lock.json from the tracked
#    templates. The CloudLinux Node selector rewrites
#    backend/package.json on the server (observed: size differs
#    from the committed file within a minute of every pull), and
#    npm/selector activity rewrites package-lock.json too. Either
#    one makes the git tree dirty and cPanel then refuses to
#    deploy ("No uncommitted changes"). So BOTH files are
#    gitignored and the *.cpanel.json templates are the tracked
#    sources of truth, copied fresh at every deploy. npm ci reads
#    the materialised package-lock.json exactly as before.
cp package.cpanel.json package.json
cp package-lock.cpanel.json package-lock.json
echo "== package.json + package-lock.json restored from templates"

# 0b. Whatever happens below — success, npm failure, OOM, missing
#     artifact — leave the working tree clean. package.json and
#     package-lock.json are ignored now, but belt-and-braces:
#     restore the tracked files this script or npm could touch
#     (templates, committed dist/ + Prisma client, app entry,
#     schema) and re-materialise the ignored copies from the
#     restored templates. Only these named paths are restored, so
#     running the script by hand never wipes unrelated local work.
restore_tree() {
  status=$?
  if command -v git >/dev/null 2>&1; then
    git -C "$APP_DIR" checkout -- \
      package.cpanel.json package-lock.cpanel.json \
      dist generated/prisma-client prisma/schema.prisma app.js \
      >/dev/null 2>&1 || true
  fi
  cp package.cpanel.json package.json 2>/dev/null || true
  cp package-lock.cpanel.json package-lock.json 2>/dev/null || true
  echo "== Working tree restored clean (deploy exit $status)"
  exit "$status"
}
trap restore_tree EXIT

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
#    npm ci, NOT npm install: ci installs exactly what the lock
#    template says. package.json/lock on disk are gitignored
#    copies (step 0), so even if npm or the selector rewrites
#    them the git tree stays clean and cPanel keeps deploying.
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

# 3. Committed Prisma client + committed dist/ (no generate/build
#    on the server — see header). Fail early with a clear message if
#    the committed artifacts are missing, instead of booting a
#    half-deployed app.
if [ ! -f dist/index.js ]; then
  echo "!! dist/index.js missing — the committed build did not arrive."
  echo "!! Aborting deploy; check that backend/dist is committed and pulled."
  exit 1
fi
if [ ! -f generated/prisma-client/index.js ]; then
  echo "!! generated/prisma-client missing — committed Prisma client not found."
  echo "!! Aborting deploy; check that backend/generated is committed and pulled."
  exit 1
fi
echo "== Installing committed Prisma client into node_modules/.prisma/client"
mkdir -p node_modules/.prisma
rm -rf node_modules/.prisma/client
cp -r generated/prisma-client node_modules/.prisma/client

# Query engines are NOT committed (39 MB of binaries); download the
# two rhel builds for Prisma 6.19.3 and verify sha256. Both are
# fetched because the CloudLinux OpenSSL version (1.1 vs 3.0) is not
# known in advance; the client picks the right one at runtime.
# Cached under generated/.engines-cache/ (gitignored) so repeat
# deploys do not re-download. This is a plain curl of a .gz — none
# of the WASM/memory load that made `prisma generate` OOM here.
PRISMA_ENGINES_COMMIT="c2990dca591cba766e3b7ef5d9e8a84796e47ab7"
ENGINE_CACHE="generated/.engines-cache"
mkdir -p "$ENGINE_CACHE"
fetch_engine() {
  target="$1"; sha="$2"
  dest="$ENGINE_CACHE/libquery_engine-$target.so.node"
  if [ -f "$dest" ] && echo "$sha  $dest" | sha256sum -c - >/dev/null 2>&1; then
    echo "== Query engine $target already cached"
  else
    echo "== Downloading query engine $target"
    curl -fsSL --retry 3 --max-time 300 \
      "https://binaries.prisma.sh/all_commits/$PRISMA_ENGINES_COMMIT/$target/libquery_engine.so.node.gz" \
      | gunzip > "$dest.tmp"
    mv "$dest.tmp" "$dest"
    echo "$sha  $dest" | sha256sum -c -
  fi
  cp "$dest" "node_modules/.prisma/client/libquery_engine-$target.so.node"
}
fetch_engine "rhel-openssl-1.1.x" "f20c6e2dcebff809532f24cc1af5e47bdd7e735c1ef8da49e36076fa4ac23515"
fetch_engine "rhel-openssl-3.0.x" "a2924eab1c78a0a7bb67edac5738939fa10589ef073af5542f53812a22e4a7d8"
ls -la node_modules/.prisma/client/libquery_engine-*.so.node

# 4. Migrations, only when a database is configured. Non-fatal: the
#    schema-engine is a native binary (not the WASM generate step
#    that OOMed), but if it still fails we log it and continue so
#    Passenger restarts and /health can answer. A failed migration
#    must then be applied manually (Supabase SQL editor) — API
#    queries against unmigrated tables will error until then.
if [ -n "${DATABASE_URL:-}" ]; then
  echo "== prisma migrate deploy"
  if npx prisma migrate deploy; then
    echo "== Migrations OK"
  else
    echo "!! WARNING: prisma migrate deploy FAILED — continuing deploy."
    echo "!! Apply the migration SQL manually in Supabase, then redeploy."
  fi
else
  echo "!! DATABASE_URL not set (backend/.env missing?) — skipping migrations."
  echo "!! The app will refuse to start in production until .env is created."
fi

# 5. Drop dev dependencies again (disk is tight on shared hosting).
#    --package-lock=false so prune leaves the materialised lock
#    copy alone (it is gitignored either way; see step 0).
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
