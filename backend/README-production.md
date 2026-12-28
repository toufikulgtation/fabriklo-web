# Fabriklo backend — production notes

Express + Prisma + Supabase Postgres. This file is the deploy checklist;
API contracts for the frontend are at the bottom.

## 1. Install & migrate (order matters)

```bash
cd backend
npm install                 # helmet + nodemailer were added — required
npx prisma generate
npx prisma migrate deploy   # applies prisma/migrations/* (incl. 20261228170000_contact_and_order_restock)
npm run prisma:seed         # 12 products + size variants (idempotent)
npm run prisma:seed-admin   # categories, coupons, 6 blog posts, settings,
                            # sample reviews, variants for existing products
npm run build && npm start
```

Seeds are idempotent: re-running never resets variant stock, coupon
`used` counts, admin settings, or an existing admin password.

Local dev instead of `migrate deploy`: `npx prisma migrate dev`.

## 2. Env checklist (backend/.env — never commit)

| Var | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | **prod: required** | Supabase **transaction pooler**, port 6543, `?pgbouncer=true`. Missing/placeholder in production = server refuses to start |
| `DIRECT_URL` | yes | Session pooler / direct, port 5432 — migrations + backup only |
| `JWT_SECRET` | **prod: required** | ≥32 chars, `openssl rand -hex 32`. Missing/short/placeholder in production = server refuses to start |
| `NODE_ENV` | prod | `production` (secure cookie, CSP on) |
| `PORT` | no | default 4000 |
| `CORS_ORIGINS` / `FRONTEND_ORIGIN` | **prod: one required** | comma-separated exact frontend origins, no trailing slash. `CORS_ORIGINS` wins. Neither set in production = server refuses to start (no localhost fallback) |
| `TRUST_PROXY` | behind proxy | `1` on Render/Railway/Hostinger/Nginx so rate limits see real IPs. Leave empty otherwise |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | uploads | service-role key is server-only, never `NEXT_PUBLIC_` |
| `SMS_API_URL`, `SMS_API_KEY` | prod OTP | without them OTP only prints in dev; production throws |
| `SMTP_HOST/PORT/SECURE/USER/PASS`, `MAIL_FROM` | campaigns | without SMTP, newsletter campaigns stay `queued` (never faked as sent) |
| `BODY_LIMIT`, `UPLOAD_BODY_LIMIT` | no | defaults `256kb` / `12mb` (upload route only) |
| `RATE_LIMIT_*` | no | per-IP buckets, see `.env.example`; `0` disables |
| `BACKUP_DIR`, `BACKUP_KEEP_DAYS` | no | defaults `backups`, `14` |
| `ADMIN_NAME/PHONE/EMAIL/PASSWORD` | seed only | first admin; remove/rotate after seeding |

Security in code: helmet headers, strict CORS allow-list, bucketed rate
limits (global/auth/otp/order/review/return/coupon/newsletter/search),
body limits, sanitized free-text input, guarded transactional stock +
coupon increments. Rate limiting is in-memory: one instance only — move
to Redis before scaling out. Same for the admin SSE hub.

## 3. Supabase notes

- Runtime must use the pooler URL (6543); migrations/backup use
  `DIRECT_URL` (5432). Mixing them up causes prepared-statement errors
  (runtime) or pooler limits during migrate.
- Storage bucket `fabriklo-media` must exist and be public-read for
  product images; writes go through the service-role key server-side.
- Enable Supabase automatic backups (paid plans) **and** keep your own
  `pg_dump` copies off-site — do not rely on one mechanism.
- Rotate any key that was ever pasted into chat/screenshots before launch.

## 4. Backup & restore

```bash
cd backend
npm run backup
# -> backups/fabriklo-YYYYMMDD-HHMMSS.dump (pg_dump custom format,
#    uses DIRECT_URL from env or backend/.env; needs pg_dump installed)
BACKUP_DIR=/var/backups/fabriklo BACKUP_KEEP_DAYS=30 npm run backup
```

Schedule daily (cron example, adjust path):

```cron
15 3 * * * cd /path/to/fabriklo-web/backend && npm run backup >> backup.log 2>&1
```

Restore — **test on a scratch database first**, it replaces data:

```bash
pg_restore --dbname="$DIRECT_URL" --no-owner --no-privileges \
  --clean --if-exists backups/fabriklo-YYYYMMDD-HHMMSS.dump
npx prisma migrate deploy   # if the dump predates the latest migration
```

## 5. API contracts (frontend part 2)

Money is integer BDT everywhere. Errors are `{ error: string }`.

### Variants / stock
- `GET /api/products` / `GET /api/products/:id` — product now also has
  `variants[]` (active; each with `id, colour, colourHex, size, sku,
  price|null, comparePrice|null, effectivePrice, effectiveComparePrice,
  stock, active`), `hasVariants`, `variantStock`, `productStock`,
  `colours[]`, `availableSizes[]`. `stock` = variant sum when variants
  exist, else legacy product stock.
- `GET /api/products/:id/variants` → `{ variants, hasVariants, stock }`
- `GET /api/products/stock?ids=a,b` → `{ stock:{id:n},
  variantStock:{variantId:n}, variants:{id:[{id,colour,size,sku,stock,price}]} }`
- `POST /api/products/stock/check` `{items:[{id, variantId?, size?,
  colour?, qty}]}` → `{ ok, lines:[{id, variantId, size, colour, sku,
  qty, stock, ok, outOfStock, variantMissing}], stock }`

### Orders / promo
- `POST /api/coupons/validate` `{code, subtotal, shipping?|zone?}` →
  `{ valid, error?, code, type, value, discount, shippingDiscount,
  subtotal, shipping, total, minSpend, usageLimit, usedCount, expiresAt }`
  (HTTP 200 even when `valid:false`).
- `POST /api/orders` items accept `variantId` (preferred) or
  `size`+`colour`. Products with variants require a matching variant;
  products without variants use product stock. `promoCode` is validated
  against the Coupon table (active/window/minSpend/usageLimit);
  an invalid code returns `400 {error, code:"INVALID_PROMO"}` — nothing
  is hardcoded. Freeship sets `shipping` to 0. Order items snapshot
  `variantId, variantSku, variantColour, productName, unitPrice`.

### Reviews
- `POST /api/reviews` `{productId, name, rating 1-5, title?, body,
  orderCode?}` → `201 {review (status:"pending"), verifiedOrder}`.
  `orderCode`, when given, must be an order containing the product.
- `GET /api/reviews?productId=&limit=` and
  `GET /api/reviews/product/:productId` → approved only
  `{ items, summary:{count, average} }`.
- Admin approves with existing `PATCH /api/admin/reviews/:id {status}`.

### Returns / exchange
- `POST /api/returns` `{orderCode, phone, type:"return"|"exchange",
  reason, details?, email?, items:[{productId, variantId?, size?, qty,
  exchangeSize?, exchangeColour?}]}` → `201 {item}` status `pending`.
  Guest ownership = orderCode + order phone (signed-in owner may omit
  phone). One open request per order.
- `GET /api/returns?orderCode=&phone=` guest lookup;
  `GET /api/returns/mine` signed-in list.
- Admin: `GET /api/admin/returns?status&q&page&limit`,
  `GET /api/admin/returns/:id`,
  `PATCH /api/admin/returns/:id {status, adminNote?, restock?}` —
  statuses `pending|approved|rejected|received|refunded|exchanged`;
  `restock:true` returns qty to variant/product stock exactly once.

### Admin variants / inventory / coupons
- `GET /api/admin/products/:id/variants`, `POST .../variants`,
  `POST .../variants/generate {colours?, sizes?, stockPerVariant?}`,
  `GET /api/admin/variants?productId&q&lowStock=1`,
  `PATCH /api/admin/variants/:id`, `DELETE /api/admin/variants/:id`
  (409 if ordered — deactivate instead),
  `PATCH /api/admin/inventory/variants/:id {stock}`.
  `GET /api/admin/inventory` rows now include `variants[]` + `variantStock`.
- Coupon create/update accept `minSpend`, `usageLimit` (null =
  unlimited), `startsAt`, `expiresAt`, `active`, `type`
  (`percent|fixed|freeship`), `value`. `used` is the used count.

### Public settings / contact / newsletter
- `GET /api/settings/public` (alias `GET /api/settings`) →
  `{ settings, delivery, payment, paymentMethods, store }` where
  `delivery = { dhakaCharge, outsideCharge, freeAbove,
  freeShippingThreshold, cod, zones:[{id:"dhaka"|"outside",label,fee}] }`,
  `paymentMethods = { cod, bkash, card }` (booleans from admin
  delivery/payment settings). Checkout must use these; `POST
  /api/orders` enforces the same fees, free-shipping threshold
  (`freeAbove`, 0 = disabled) and enabled payment methods
  (disabled method → `400 {code:"PAYMENT_METHOD_DISABLED"}`).
- `POST /api/contact` `{name, email, phone?, subject?, message}` →
  `201 {item:{id,status:"new",createdAt}, message}`; persisted in
  `ContactMessage`. Invalid input → `400`, never fake success.
  Admin inbox: `GET /api/admin/contact?status&q&page&limit`,
  `GET /api/admin/contact/:id`,
  `PATCH /api/admin/contact/:id {status:new|read|replied|archived}`.
- `POST /api/newsletter` `{email}` → new `201 {subscriber,
  alreadySubscribed:false}`; duplicate `200 {subscriber,
  alreadySubscribed:true}`; invalid email `400`.

### Order lookup / unpublished / restock rules
- `GET /api/orders/:orderCode?phone=01...` — phone is **required**
  and must match the order phone. Missing/wrong phone and unknown
  code all return the same generic `404 {error:"Order not found."}`
  with no customer data. Same rule for guest
  `GET /api/returns?orderCode=&phone=` (signed-in owner exempt).
- Unpublished products (`published:false`) are hidden from
  `GET /api/products`, `/:id`, `/:id/variants`, `/stock`,
  `POST /stock/check` (`ok:false`), search suggest, public hero
  slides and reviews, and rejected by `POST /api/orders` exactly
  like an unknown product. Admin product routes still see them.
  Public product payloads include `variants[]`, `images[]`
  (from `img`), `price`/`comparePrice` and effective variant prices.
  `GET /api/blog` + `GET /api/blog/:slug` return published posts
  only, dynamically by slug.
- Cancel/return restock is exactly-once: cancelling an order
  (`PATCH /api/admin/orders/:id/status {status:"CANCELLED"}`)
  atomically claims `Order.restocked` and restores variant stock
  for variant lines / product stock for non-variant lines in one
  transaction; repeats are no-op `200 {item, restockedNow:false}`.
  `CANCELLED` is terminal and `DELIVERED` orders cannot be
  cancelled (use returns). Return restock
  (`PATCH /api/admin/returns/:id {restock:true}`) likewise claims
  `ReturnRequest.restocked` atomically; repeats return
  `restockedNow:false`. Return qty is capped cumulatively across
  all non-rejected returns for the order.

### Blog / newsletter / search
- `GET /api/blog?category&q&limit`, `GET /api/blog/:slug` — published
  only. Six full posts are seeded by `prisma:seed-admin`.
- `POST /api/newsletter {email}` subscribe — see duplicate rule above.
- Admin `POST /api/admin/newsletter/campaign {subject, body, testEmail?}`
  → `{item, smtpConfigured, message?}`; campaign `status` is
  `queued` (no SMTP — nothing sent), or `sent|partial|failed` with real
  `sentCount/failedCount`. `GET /api/admin/newsletter/campaigns` lists.
- `GET /api/search/suggest?q=&limit=` → `{query, products[],
  categories[], blog[]}` (q shorter than 2 chars → empty lists).
