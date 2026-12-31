#!/bin/bash
# Fabriklo backend deploy for cPanel shared hosting (CloudLinux
# NodeJS Selector + Passenger). Triggered by .cpanel.yml on
# "Update from Remote", or run by hand:  bash backend/deploy-cpanel.sh
#
# What it does:
#   0. Re-runs itself through tee so the WHOLE deploy output lands
#      in backend/deploy.log (gitignored via *.log) — cPanel's UI
#      does not show deploy stdout, so this file is the only way
#      to see "Migrations OK" vs WARNING and where a deploy died.
#      Connection strings / secret-looking KEY=value pairs are
#      redacted by sed before they reach the log or the console.
#   1. Activates the Node.js virtualenv created by Setup Node.js App
#      (~/nodevenv/<app-root>/<version>/bin/activate), any version.
#   2. Installs dependencies with npm ci (never rewrites the lock
#      file, so the git tree stays clean for cPanel) INCLUDING dev
#      (Prisma CLI is needed to migrate) but WITHOUT optional deps —
#      the ML cutout package is far too heavy for shared hosting; the
#      corner-colour cutout fallback in src/lib/cutout.ts is used.
#   3. prisma migrate deploy, if DATABASE_URL is available (from
#      backend/.env — create it in File Manager, never commit it).
#      A migration failure is logged loudly but does not block the
#      restart, so the app can still boot and /health can answer;
#      check deploy.log and run the migration SQL in Supabase
#      if this step fails.
#   4. Prunes dev dependencies again to save disk (4 GB plan).
#   5. Installs the COMMITTED Prisma client (generated/prisma-client/)
#      into node_modules/.prisma/client and downloads the debian +
#      rhel query engines (binaries.prisma.sh, sha256-verified, cached in
#      generated/.engines-cache/ so repeat deploys skip the download).
#      Done AFTER prune: npm prune deletes node_modules/.prisma as
#      extraneous, so copying the client before prune loses it.
#      There is NO `prisma generate` and NO TypeScript build on the
#      server: generate OOMs under the CloudLinux LVE virtual-memory
#      limit (4 GB) even with a small heap, so the generated client
#      and the compiled dist/ are built off-server and committed.
#      After changing prisma/schema.prisma or backend/src, regenerate
#      + rebuild off-server and commit generated/ and dist/ together.
#   6. Heals broken/looping symlinks (a previous mv can leave the
#      venv target as a self-referential loop: "Too many levels of
#      symbolic links"), restores the CloudLinux symlink layout
#      (node_modules -> ~/nodevenv/.../lib/node_modules), deriving
#      the target from the venv when the symlink is missing, then
#      VERIFIES that
#      dotenv/express/.prisma-client are reachable through the
#      final layout and imports. If verification fails it falls
#      back to a real node_modules directory; if that also fails
#      the deploy exits non-zero instead of looking successful
#      while Passenger serves 503 "Cannot find module 'dotenv'".
#   7. Touches tmp/restart.txt so Passenger restarts the app.
#   8. On exit (success OR failure) restores any tracked file the
#      deploy touched, so the git tree is clean afterwards and
#      cPanel keeps the Deploy button enabled for the next deploy.
set -e

# 0. Log everything to backend/deploy.log. Re-exec through a pipe
#    (not process substitution) so tee is guaranteed to finish
#    flushing before this script exits. PIPESTATUS preserves the
#    real deploy exit code. sed redacts postgres URLs and
#    secret-looking assignments so .env values can never leak
#    into the log via npm/prisma error output.
if [ -z "${FABRIKLO_DEPLOY_LOG:-}" ]; then
  export FABRIKLO_DEPLOY_LOG=1
  LOG_DIR="$(cd "$(dirname "$0")" && pwd)"
  bash "$0" "$@" 2>&1 \
    | sed -u -E \
        -e 's#(postgres(ql)?://[^:/@[:space:]]+):[^@[:space:]]+@#\1:***@#g' \
        -e 's#([A-Za-z_]*(PASSWORD|SECRET|TOKEN|SERVICE_ROLE_KEY)[A-Za-z_]*)=[^[:space:]]+#\1=***#g' \
    | tee "$LOG_DIR/deploy.log"
  exit "${PIPESTATUS[0]}"
fi

cd "$(dirname "$0")"
APP_DIR="$(pwd)"
echo "== Fabriklo backend deploy: $APP_DIR"
echo "== Started: $(date '+%Y-%m-%d %H:%M:%S %Z')"
# Evidence for layout bugs: what node_modules looks like BEFORE we
# touch anything (symlink to where? real dir? missing?).
if [ -L node_modules ]; then
  echo "== node_modules before deploy: symlink -> $(readlink node_modules)"
elif [ -d node_modules ]; then
  echo "== node_modules before deploy: real directory"
else
  echo "== node_modules before deploy: missing"
fi

# 0b. Materialise package.json + package-lock.json from the tracked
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

# 0c. Whatever happens below — success, npm failure, OOM, missing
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
# Values are exported for prisma only — never echoed (and the log
# pipe redacts them if a tool prints them).
if [ -f .env ]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | tail -1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
  DIRECT_URL="$(grep -E '^DIRECT_URL=' .env | tail -1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
  export DATABASE_URL DIRECT_URL
fi

# 2. Work out where node_modules must END UP. CloudLinux makes
#    backend/node_modules a symlink into the venv
#    (~/nodevenv/fabriklo-web/backend/<version>/lib/node_modules)
#    and the selector expects that layout; a previous deploy that
#    died mid-way can leave a real directory or a broken symlink
#    behind, and then Passenger boots against an empty venv and
#    dies with "Cannot find module 'dotenv'". So: take the target
#    from the existing symlink when there is one, otherwise derive
#    it from the venv activate path. Only accept targets matching
#    the selector layout — anything else is not safe to rm -rf,
#    so we keep a real node_modules directory instead (Node
#    resolves ./node_modules either way).
NM_TARGET=""
NM_SOURCE=""
if [ -L node_modules ]; then
  NM_TARGET="$(readlink node_modules)"
  case "$NM_TARGET" in
    /*) ;;
    *) NM_TARGET="$APP_DIR/$NM_TARGET" ;;
  esac
  NM_SOURCE="existing symlink"
elif [ -n "$ACTIVATE" ]; then
  NM_TARGET="${ACTIVATE%/bin/activate}/lib/node_modules"
  NM_SOURCE="derived from venv"
fi
NM_TARGET="${NM_TARGET%/}"
case "$NM_TARGET" in
  */nodevenv/*/lib/node_modules)
    echo "== node_modules target: $NM_TARGET ($NM_SOURCE)"
    ;;
  "")
    echo "== No venv target — keeping a real node_modules directory"
    ;;
  *)
    echo "!! node_modules target '$NM_TARGET' ($NM_SOURCE) does not match"
    echo "!! the CloudLinux selector layout — keeping a real directory instead."
    NM_TARGET=""
    ;;
esac
# A previous deploy's mv can leave a SELF-REFERENTIAL symlink loop
# behind — observed 31 Dec 2026: the venv target itself was a loop
# and the deploy died at mkdir with "Too many levels of symbolic
# links" before installing anything. Heal that here, before npm ci
# or any mkdir touches the path: a symlink that does not resolve
# (-e fails for both broken links and loops) is removed and
# replaced with a real directory. A symlink that DOES resolve is
# valid and is left strictly alone. Only ever called on the app
# root's own node_modules and on an NM_TARGET that already matched
# the */nodevenv/*/lib/node_modules pattern above, so rm can never
# reach outside the selector layout.
heal_broken_symlink() {
  heal_path="$1"
  if [ -L "$heal_path" ] && [ ! -e "$heal_path" ]; then
    echo "== Healing broken/looping symlink: $heal_path -> $(readlink "$heal_path")"
    rm -f "$heal_path"
    mkdir -p "$heal_path"
    echo "== Healed: $heal_path is now a real directory"
  fi
}
if [ -n "$NM_TARGET" ]; then
  heal_broken_symlink "$NM_TARGET"
fi
heal_broken_symlink "$APP_DIR/node_modules"
# npm ci would delete through the symlink and empty the venv, so
# remove the link first and install into a real folder; the
# symlink layout is restored in step 6.
if [ -L node_modules ]; then
  echo "== Removing node_modules symlink for npm ci"
  rm node_modules
fi
echo "== npm ci"
npm ci --include=dev --omit=optional --no-audit --no-fund

# 3. Committed artifacts must exist (no generate/build on the
#    server — see header). Fail early with a clear message instead
#    of booting a half-deployed app.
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

# 4. Migrations, only when a database is configured. Non-fatal: the
#    schema-engine is a native binary (not the WASM generate step
#    that OOMed), but if it still fails we log it and continue so
#    Passenger restarts and /health can answer. A failed migration
#    must then be applied manually (Supabase SQL editor) — API
#    queries against unmigrated tables will error until then.
#    Runs before prune because the Prisma CLI is a dev dependency.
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
#    copy alone (it is gitignored either way; see step 0b).
echo "== npm prune (dev dependencies)"
npm prune --omit=dev --omit=optional --package-lock=false --no-audit --no-fund || true

# 5b. Committed Prisma client into node_modules/.prisma/client —
#     AFTER prune, because prune deletes .prisma as extraneous.
echo "== Installing committed Prisma client into node_modules/.prisma/client"
mkdir -p node_modules/.prisma
rm -rf node_modules/.prisma/client
cp -r generated/prisma-client node_modules/.prisma/client

# Query engines are NOT committed (39 MB of binaries); download the
# debian + rhel builds for Prisma 6.19.3 and verify sha256. All
# four are fetched: server evidence 31 Dec 2026 shows Prisma
# runtime detection on this CloudLinux host reports
# "debian-openssl-1.1.x" (not rhel), and the OpenSSL version
# (1.1 vs 3.0) is not under our control; the client picks the
# right one at runtime. (Prisma ships identical binaries for
# debian/rhel at the same OpenSSL version — same sha256 — but
# the client looks the file up by detected platform name.)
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
fetch_engine "debian-openssl-1.1.x" "f20c6e2dcebff809532f24cc1af5e47bdd7e735c1ef8da49e36076fa4ac23515"
fetch_engine "debian-openssl-3.0.x" "a2924eab1c78a0a7bb67edac5738939fa10589ef073af5542f53812a22e4a7d8"
fetch_engine "rhel-openssl-1.1.x" "f20c6e2dcebff809532f24cc1af5e47bdd7e735c1ef8da49e36076fa4ac23515"
fetch_engine "rhel-openssl-3.0.x" "a2924eab1c78a0a7bb67edac5738939fa10589ef073af5542f53812a22e4a7d8"
ls -la node_modules/.prisma/client/libquery_engine-*.so.node

# 6. Restore the CloudLinux symlink layout: move the installed
#    modules into the venv target and link node_modules back to
#    it. The target is removed first — `mv node_modules <existing
#    dir>` would nest the fresh install INSIDE the old one
#    (<target>/node_modules/dotenv), leaving the symlink pointing
#    at a folder without dotenv. That is exactly the 503 we hit.
if [ -n "$NM_TARGET" ] && [ -d node_modules ] && [ ! -L node_modules ]; then
  echo "== Restoring node_modules symlink -> $NM_TARGET"
  # Belt-and-braces: if anything above re-created a loop at the
  # target, heal it again before mkdir/mv can die on it.
  heal_broken_symlink "$NM_TARGET"
  mkdir -p "$(dirname "$NM_TARGET")"
  rm -rf "$NM_TARGET"
  mv node_modules "$NM_TARGET"
  ln -s "$NM_TARGET" node_modules
fi
if [ -L node_modules ]; then
  echo "== node_modules after deploy: symlink -> $(readlink node_modules)"
else
  echo "== node_modules after deploy: real directory"
fi

# 6b. Verify the layout Passenger will actually boot against.
#     A deploy that "succeeds" while dotenv is unreachable is how
#     we got a green deploy + 503 health. If the symlink layout
#     does not verify, fall back to a real directory (un-nesting
#     a previous mv if needed); if that does not verify either,
#     fail loudly with a non-zero exit.
verify_modules() {
  # All four query engines must be present by exact platform
  # name: 31 Dec 2026 the rhel-only install passed a glob check
  # while the client looked for debian-openssl-1.1.x, giving a
  # green deploy + every DB query failing.
  [ -f node_modules/dotenv/package.json ] \
    && [ -f node_modules/express/package.json ] \
    && [ -f node_modules/.prisma/client/index.js ] \
    && [ -f node_modules/.prisma/client/libquery_engine-debian-openssl-1.1.x.so.node ] \
    && [ -f node_modules/.prisma/client/libquery_engine-debian-openssl-3.0.x.so.node ] \
    && [ -f node_modules/.prisma/client/libquery_engine-rhel-openssl-1.1.x.so.node ] \
    && [ -f node_modules/.prisma/client/libquery_engine-rhel-openssl-3.0.x.so.node ]
}
if ! verify_modules; then
  echo "!! Verification FAILED: dotenv/express/.prisma-client not reachable"
  echo "!! through node_modules. Current layout:"
  ls -la node_modules 2>&1 | head -20 || true
  if [ -L node_modules ] && [ -n "$NM_TARGET" ] && [ -d "$NM_TARGET" ]; then
    echo "!! Falling back to a real node_modules directory"
    HEAL_SRC="$NM_TARGET"
    # Previous nested mv: real modules one level too deep.
    if [ ! -f "$NM_TARGET/dotenv/package.json" ] \
       && [ -f "$NM_TARGET/node_modules/dotenv/package.json" ]; then
      HEAL_SRC="$NM_TARGET/node_modules"
      echo "!! Found nested install at $HEAL_SRC — un-nesting"
    fi
    rm node_modules
    mv "$HEAL_SRC" node_modules.heal
    rm -rf "$NM_TARGET"
    mv node_modules.heal node_modules
  fi
fi
if ! verify_modules; then
  echo "!! FATAL: node_modules still not usable after fallback."
  echo "!! Not restarting Passenger; see backend/deploy.log."
  exit 1
fi
echo "== Verified: dotenv, express, .prisma/client + 4 query engines present"
if node --input-type=module -e "await import('dotenv'); await import('express'); console.log('== Smoke check OK: dotenv + express import')"; then
  :
else
  echo "!! FATAL: smoke import of dotenv/express failed — app would not boot."
  exit 1
fi
# Prisma client import is a warning, not fatal: a wrong-OpenSSL
# engine still lets /health answer, and the log line tells us
# exactly that DB queries will fail until the engine is fixed.
if node --input-type=module -e "await import('@prisma/client'); console.log('== Smoke check OK: @prisma/client import')"; then
  :
else
  echo "!! WARNING: @prisma/client import failed (engine/OpenSSL?) —"
  echo "!! /health may answer but DB queries will fail. See deploy.log."
fi

# 7. Restart Passenger.
mkdir -p tmp
touch tmp/restart.txt
echo "== Done. Passenger restart requested (tmp/restart.txt)."
