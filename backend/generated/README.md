# Committed Prisma client — do not edit by hand

`prisma-client/` is the generated Prisma Client (v6.19.3), committed
to the repo on purpose. The rhel query-engine binaries are NOT
committed (39 MB); the deploy script downloads them from
binaries.prisma.sh at deploy time, sha256-verified and cached in
generated/.engines-cache/.

Why: the production host is cPanel shared hosting (CloudLinux).
`prisma generate` OOMs there under the LVE virtual-memory limit
(4 GB), so the deploy script (`backend/deploy-cpanel.sh`) does NOT
run generate or a TypeScript build on the server. Instead it copies
this folder into `node_modules/.prisma/client`, and the committed
`backend/dist/` is what Passenger runs.

## After changing prisma/schema.prisma or backend/src

Regenerate and rebuild OFF-server (local machine), then commit
`backend/generated/`, `backend/dist/` and the source changes
together:

```bash
cd backend
cp package.cpanel.json package.json   # local only, gitignored
npm ci --include=dev --omit=optional
npx prisma generate
npm run build
# refresh the committed client (keep BOTH rhel engines, drop the
# local-platform engine):
rm -rf generated/prisma-client
mkdir -p generated/prisma-client
cp node_modules/.prisma/client/{index.js,index.d.ts,client.js,client.d.ts,default.js,default.d.ts,package.json,schema.prisma} generated/prisma-client/
# (engines are downloaded by the deploy script; if the Prisma
# version changes, update PRISMA_ENGINES_COMMIT + sha256 values in
# deploy-cpanel.sh to match the new client)
```

`binaryTargets` in the schema must keep
`rhel-openssl-1.1.x` and `rhel-openssl-3.0.x` so both engines are
generated for the CloudLinux server (OpenSSL version unknown).
