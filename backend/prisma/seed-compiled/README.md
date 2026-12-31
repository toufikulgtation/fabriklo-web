# Compiled seeds (committed on purpose)

The cPanel server cannot run the TypeScript seeds: `tsx` is a
devDependency and deploy prunes dev dependencies. These plain-JS
builds run with production dependencies only (`@prisma/client`,
`bcryptjs`, `dotenv` — all production deps). Like `backend/dist/`
and `backend/generated/prisma-client/`, they ship in the repo.

## Run on the server (from `backend/`, after deploy + migrations)

Order matters — products first (CMS hero slides link to them), then
admin data:

```bash
node prisma/seed-compiled/seed.js        # 12 products, variants, CMS hero/content, admin user
node prisma/seed-compiled/seed-admin.js  # categories, coupons, blog, settings, sample reviews, admin user
```

`seed-cms.js` also runs standalone, but `seed.js` already calls it.

Both read `backend/.env` via dotenv (run from `backend/` so `.env`
is found): `DATABASE_URL` plus `ADMIN_NAME`, `ADMIN_PHONE`,
`ADMIN_EMAIL`, `ADMIN_PASSWORD` for the admin user.

Idempotent (upserts). Caveats on re-run:
- `seed.js` refreshes product fields and **resets the admin
  password** to `ADMIN_PASSWORD`.
- `seed-admin.js` never resets an existing admin password, coupon
  `used` counts, or admin-edited settings.

## Regenerate after editing the .ts seeds

From `backend/` (dev dependencies installed):

```bash
npx tsc prisma/seed.ts prisma/seed-admin.ts prisma/seed-cms.ts \
  --outDir /tmp/seed-build --module NodeNext --target ES2022 \
  --moduleResolution NodeNext --esModuleInterop --skipLibCheck
cp /tmp/seed-build/prisma/seed.js /tmp/seed-build/prisma/seed-admin.js \
   /tmp/seed-build/prisma/seed-cms.js prisma/seed-compiled/
sed -i 's#from "../src/lib/content-defaults.js"#from "../../dist/lib/content-defaults.js"#' \
  prisma/seed-compiled/seed-cms.js
```

The sed step points seed-cms at the committed `dist/` build of
content-defaults instead of the TypeScript source tree.
