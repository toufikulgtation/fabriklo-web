# Fabriklo CMS backend (hero slides + site content + auto cutout)

Added 2026-12-28. Backend only — the frontend still reads its local
catalogue until it is wired to `GET /api/content`.

## Data model

- `HeroSlide` (new table, migration `20261228160000_cms_hero_slides`):
  `id, productId? -> Product (SET NULL), title, tagline, imageUrl,
  ctaLabel, ctaHref, sortOrder, active, createdAt, updatedAt`.
- Site-content blocks reuse the existing `StoreSetting` table:
  key `content:<key>`, value = JSON string. Known keys: `hero`,
  `marquee`, `categories`, `lookbook`, `story`, `newsletter`, `footer`.
  Defaults in `src/lib/content-defaults.ts` mirror the current homepage,
  so the API serves correct copy before any seed/admin edit.

## Setup

```bash
cd backend
npm install                 # also installs the optional cutout engine
npm run prisma:generate
npm run prisma:deploy       # or prisma:migrate in dev
npm run prisma:seed-cms     # create-only; never overwrites admin edits
```

`npm run prisma:seed` also seeds the CMS (after products/variants).

## Admin API (admin JWT, same auth as the rest of /api/admin)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/hero-slides` | all slides, display order, product summary included |
| POST | `/api/admin/hero-slides` | `{title, tagline?, imageUrl?, productId?, ctaLabel?, ctaHref?, sortOrder?, active?}` — image/title/CTA are filled from the product when blank |
| PUT | `/api/admin/hero-slides/reorder` | `{ids:[...]}` in display order, or `{items:[{id,sortOrder}]}` |
| GET | `/api/admin/hero-slides/:id` | |
| PATCH/PUT | `/api/admin/hero-slides/:id` | partial update |
| PATCH | `/api/admin/hero-slides/:id/toggle` | `{active?}` — flips when omitted |
| DELETE | `/api/admin/hero-slides/:id` | |
| GET | `/api/admin/content` | all blocks `{items:[{key,value,source,updatedAt}], keys}` |
| GET | `/api/admin/content/:key` | stored value or homepage default (`source` says which) |
| PUT | `/api/admin/content/:key` | `{value:<any JSON>}` — sanitized, 64 KB cap; custom keys allowed (`^[a-z][a-z0-9-]{1,40}$`) |
| DELETE | `/api/admin/content/:key` | drop the override; the default takes over |

Every mutation writes an `AuditLog` row (`hero-slide.*`, `content.*`,
`media.upload` with the cutout method).

## Public API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/content` | `{heroSlides:[active, sorted, +product], content:{hero,marquee,categories,lookbook,story,newsletter,footer,...}}`, `Cache-Control: public, max-age=60, stale-while-revalidate=300` |
| GET | `/api/content/hero-slides` | active slides only |
| GET | `/api/content/:key` | one block |

## Auto cutout upload

`POST /api/admin/media/upload` with `cutout: true` in the body (or
`?cutout=true`). The original is uploaded as before; then a transparent
cutout is attempted and uploaded as a second MediaAsset (`"<name> (cutout)"`).

Response additions: `originalUrl`, `cutoutUrl`, and
`cutout: {requested, originalUrl, cutoutUrl, method, warning, width,
height, sizeKb, transparentRatio, item}`. Top-level `url` prefers the
cutout; without a cutout it stays the original.

Engines, in order:

1. `existing-alpha` — image already transparent: trim/pad/compress only.
2. `imgly` — `@imgly/background-removal-node` (optionalDependency,
   dynamic import). Real ML matting. First run loads the ONNX model
   (~40 MB small / ~80 MB medium), so the first cutout is slow.
3. `corner-color` — sharp corner-colour removal for plain studio
   backgrounds. Refuses busy backgrounds instead of eating the product.
4. `none` — no believable cutout: `cutoutUrl: null`, `warning` explains,
   original kept. A cutout is never faked.

Successful cutouts are trimmed to the subject, centre-padded ~4% with
transparency, capped at 1600px, encoded WebP (alpha preserved), and
stored via the same Supabase pipeline (`uploadProcessedBuffer`).

### Cutout env vars

| Var | Default | Meaning |
| --- | --- | --- |
| `CUTOUT_ENGINE` | `auto` | `auto` \| `imgly` \| `corner` \| `off` |
| `CUTOUT_MODEL` | `small` | `small` (~40 MB) \| `medium` (~80 MB) |
| `CUTOUT_TIMEOUT_MS` | `120000` | ML engine timeout |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | — | existing storage config; without them images fall back to data URLs with a warning |

Note: `@imgly/background-removal-node` is heavy (~130 MB unpacked +
onnxruntime-node). It is an **optional** dependency: if the host cannot
install/run it, remove it and cutouts fall back to corner-colour with an
honest warning. After pulling this change, run `npm install` once so
`package-lock.json` includes it before any `npm ci` deploy.
