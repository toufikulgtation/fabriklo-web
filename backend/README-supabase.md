# Fabriklo on Supabase — database + image storage

Supabase hosts both: Postgres (database) and Storage (product/blog/media images).
Images are compressed twice: in the browser (canvas, max 1600px WebP q0.82),
then again on the server with sharp (max 1600px WebP q80 + 600px thumb q75)
before upload to the `fabriklo-media` bucket.

## 1. Create the project
1. supabase.com → New project (region: Singapore `ap-southeast-1` is closest to BD).
2. Save the database password.

## 2. Database URLs → backend/.env
Project Settings → Database → Connection string:
- `DATABASE_URL` = **Transaction pooler**, port **6543**, keep `?pgbouncer=true` (app runtime).
- `DIRECT_URL` = **Session pooler / direct**, port **5432** (Prisma migrations).

```bash
cd backend
cp .env.example .env   # paste both URLs + JWT_SECRET
npm install            # installs @supabase/supabase-js + sharp
npx prisma migrate deploy   # or: npx prisma migrate dev (first time)
npx prisma generate
npm run prisma:seed
npx tsx prisma/seed-admin.ts
npm run dev
```

Prisma schema already has `directUrl = env("DIRECT_URL")`, so migrations use the
direct connection while the app uses the pooler. For local Postgres, set both
URLs to the same local connection string.

## 3. Storage bucket
1. Supabase Dashboard → Storage → New bucket:
   - Name: `fabriklo-media`
   - **Public bucket: ON** (product images must load on the storefront without auth).
2. No extra policies are needed for uploads: the backend uploads with the
   **service_role** key, which bypasses RLS. Public read comes from the public bucket.
3. Optional hardening (SQL editor) — allow public read only, no public writes:

```sql
create policy "Public read fabriklo-media"
  on storage.objects for select
  using (bucket_id = 'fabriklo-media');
-- Do NOT add public insert/update/delete policies.
-- Writes happen server-side with the service_role key only.
```

## 4. Storage keys → backend/.env
Project Settings → API:
- `SUPABASE_URL` = Project URL (`https://PROJECT_REF.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` = `service_role` secret key.
  **Server-only.** Never put it in frontend code, never `NEXT_PUBLIC_`, never commit it.
- `SUPABASE_STORAGE_BUCKET=fabriklo-media`

Restart the backend after changing `.env`.

## 5. How upload works
Admin panel (product image / blog cover / media library) →
browser compresses to WebP ≤1600px → `POST /api/admin/media/upload` (admin only) →
sharp re-compresses + makes a 600px thumb → Supabase Storage
(`products/…`, `blog/…`, `thumbs/…`) → public URL saved in `MediaAsset`
and returned to the form.

If `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are missing, upload still works
locally: the compressed image is stored as a data URL in the database and the
admin UI shows a warning. Set the env vars before production.

Deleting a media item also removes the file (+ thumb) from Supabase Storage.

## Limits
- Upload accepts png/jpg/webp/gif/avif data URLs up to 10 MB (after browser compression).
- Free Supabase tier: 500 MB database, 1 GB storage — plenty for launch; watch usage in the dashboard.
