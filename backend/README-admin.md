# Fabriklo Admin API — setup

Backend admin endpoints for the Fabriklo admin panel. Everything lives under
`/api/admin` and requires a signed-in user with `role = "admin"`
(`requireAuth` + `requireAdmin` on every route). Failures return JSON
`{ "error": "..." }` with a proper HTTP status code. Every mutation writes an
`AuditLog` row (best-effort — a failed audit write never fails the request).

## Files

| File | What it is |
| --- | --- |
| `prisma/schema.prisma` | Full schema: existing models + admin fields/models |
| `prisma/migrations/20261228130000_admin/migration.sql` | PostgreSQL DDL for the admin additions |
| `src/routes/admin.ts` | The admin router |
| `src/index.ts` | App entry, mounts `/api/admin` alongside products/orders/newsletter/auth |
| `prisma/seed-admin.ts` | Idempotent admin seed (categories, coupons, blog, settings, sample reviews, optional admin user) |

## Schema changes

- `Product` gains `comparePrice Int?`, `featured Boolean @default(false)`,
  `published Boolean @default(true)`, `sizes String @default("S,M,L,XL")`,
  `sku String?`.
- `User` gains `adminRole String?`, `lastActiveAt DateTime?`
  (updated automatically on admin API calls).
- New models: `Category`, `Coupon`, `Review`, `BlogPost`, `MediaAsset`,
  `StoreSetting`, `AdminNotification`, `AuditLog`.

## Setup (on the machine that has the real backend + database)

```bash
cd backend

# 1. Apply the migration (uses DATABASE_URL from .env)
npx prisma migrate deploy
#    …or, in dev, if you prefer Prisma to record it interactively:
#    npx prisma migrate dev

# 2. Regenerate the Prisma client (new models)
npx prisma generate

# 3. Seed admin data (safe to re-run)
npx tsx prisma/seed-admin.ts

# 4. Run the API as usual
npm run dev   # or your existing start command
```

`tsx` is needed to run the seed. If it is not installed yet:

```bash
npm install -D tsx
```

Optional `package.json` scripts:

```json
{
  "scripts": {
    "seed:admin": "tsx prisma/seed-admin.ts",
    "prisma:generate": "prisma generate",
    "prisma:migrate": "prisma migrate deploy"
  }
}
```

## Creating the first admin

Option A — env vars + seed (recommended). In `backend/.env`:

```bash
ADMIN_NAME="Your Name"
ADMIN_PHONE="01XXXXXXXXX"
ADMIN_EMAIL="you@example.com"
ADMIN_PASSWORD="a-strong-password"
```

Then run `npx tsx prisma/seed-admin.ts`. If that phone/email already exists,
the user is promoted to admin (`adminRole = "Super Admin"`) and their
password is **not** reset. The existing main seed (`prisma/seed.ts`, if it
also reads `ADMIN_*`) keeps working the same way.

Option B — once one admin exists, create more from the panel via
`POST /api/admin/roles`.

The admin signs in through the normal `POST /api/auth/login` flow; the
session cookie / Bearer token then authorizes `/api/admin/*`.

## What the seed creates

- Categories: Tops, Layers, Bottoms & More, Accessories, New Mood.
- Coupons: `FABRIKLO10` (10% off), `NEWYEAR25` (25% off), `FREESHIP`
  (type `freeship`, value 0). Re-running never resets `used` counts or
  re-activates a coupon an admin switched off.
- 6 published blog posts (Styling / Fit / Fabric Care) matching the
  frontend slugs.
- Settings defaults for `delivery`, `payment`, `store` (only if not
  already saved — admin edits are never overwritten).
- 3 sample reviews, only when the `Review` table is empty.

## Endpoints

All under `/api/admin`, admin-only. List responses use
`{ items, total, page, pages }` where paginated; single resources use
`{ item }`.

### Dashboard
- `GET /stats` → `{ stats: { totalSales, orders, customers, pending, lowStock },
  chart: number[12]` (revenue per week, last 12 weeks, cancelled excluded),
  `recentOrders` (latest 6, items with product name/img),
  `lowStockProducts` (stock ≤ 10), `topProducts: [{ name, units, revenue }]`
  (top 5), `reports: { revenue, avgOrder, conversion, returnRate } }`.
  `conversion` = delivered ÷ all orders (%), `returnRate` = cancelled ÷ all
  orders (%) — simple honest ratios until visitor analytics exists.

### Products
- `GET /products?q&cat&page&limit`
- `POST /products` — `id` slugified from `name` if not given; validates
  name/price/cat (`cat` must be Tops/Layers/Bottoms/Accessories)
- `GET /products/:id`
- `PATCH /products/:id` — partial update
- `DELETE /products/:id` — `409` if the product has order items
  (unpublish with `published: false` instead)

### Categories
- `GET /categories` — each item includes `productCount` matched from
  `Product.cat` by name ("Bottoms & More" → Bottoms, "New Mood" → featured)
- `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id`

### Orders
- `GET /orders?q&status&page&limit` — items include `product: { name, img }`
- `GET /orders/:id` — matches internal `id` **or** public `orderCode`
- `PATCH /orders/:id/status` `{ status }` — PENDING/CONFIRMED/SHIPPED/
  DELIVERED/CANCELLED; also creates an admin notification

### Customers
- `GET /customers?q&page&limit` — `role = customer` users with
  `orderCount` and `totalSpent` (cancelled orders excluded), no password hash
- `GET /customers/:id` → `{ customer, orders }`

### Inventory
- `GET /inventory?q` — products, lowest stock first
- `PATCH /inventory/:id` `{ stock }` — must be ≥ 0

### Coupons
- `GET /coupons`, `POST /coupons`, `PATCH /coupons/:id`, `DELETE /coupons/:id`
- `code` is stored uppercase and unique; `type` is `percent` | `fixed` |
  `freeship` (percent capped at 100)

### Reviews
- `GET /reviews?status` — `pending` | `approved` | `hidden`
- `PATCH /reviews/:id` `{ status }`, `DELETE /reviews/:id`

### Blog
- `GET /blog`, `POST /blog` (slug auto from title), `GET /blog/:id`
  (id or slug), `PATCH /blog/:id`, `DELETE /blog/:id`
- `status` is `draft` | `published`; editing the title does not re-slug
  unless `slug` is sent explicitly

### Media
- `GET /media` — merged list: stored `MediaAsset` rows (`source: "upload"`),
  product images (`id: "product-<id>"`, kind `Products`), and the frontend
  lookbook images (kind `Lookbook`)
- `POST /media` `{ name, url, kind?, size? }`
- `DELETE /media/:id` — only stored assets; product/lookbook images return
  `400` (manage them from the product/frontend)

### Newsletter
- `GET /newsletter?q&page&limit`
- `DELETE /newsletter/:id`
- `GET /newsletter/export.csv` — `text/csv` attachment download

### Settings
- `GET /settings/:group` → `{ values }` for `delivery` | `payment` | `store`,
  stored as JSON in `StoreSetting` under key `settings:<group>`, merged over
  defaults:
  - delivery: `{ dhakaCharge: 60, outsideCharge: 120, freeAbove: 3000, cod: true }`
  - payment: `{ cod: true, bkash: true, card: false, advanceOutside: false }`
  - store: `{ name: "Fabriklo", tagline: "Not for everyone. Always for you!",
    supportPhone: "", maintenance: false }`
- `PUT /settings/:group` `{ values }` — merges and saves; unknown keys are
  ignored

### Roles (admin users)
- `GET /roles` — admins with `adminRole`, `lastActiveAt`, `createdAt`
  (no password hash)
- `POST /roles` `{ name, phone, email?, password, adminRole? }` — bcrypt
  hashed, `role = admin`, `phoneVerified = true`
- `PATCH /roles/:id` `{ adminRole }`
- `DELETE /roles/:id` — demotes to customer (orders stay intact);
  you cannot remove your own admin access

### Notifications & audit
- `GET /notifications` → `{ items, unread }` — stored notifications plus
  live derived alerts (pending orders, low stock). Derived alerts stay
  "unread" while the condition exists.
- `POST /notifications/read-all` — marks stored notifications read
- `GET /audit?page&limit` — who did what, newest first
