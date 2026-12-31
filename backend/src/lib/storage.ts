import { loadSharp } from "./sharp.js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Supabase Storage + server-side image compression.
// SUPABASE_SERVICE_ROLE_KEY is server-only: never expose it to the frontend,
// never prefix it with NEXT_PUBLIC_, never commit it.

const bucket = () => process.env.SUPABASE_STORAGE_BUCKET?.trim() || "fabriklo-media";

let client: SupabaseClient | null = null;
function supabase(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  if (!client) {
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

export const supabaseConfigured = (): boolean => supabase() !== null;

export interface ProcessedImage {
  url: string;
  thumbUrl: string | null;
  sizeKb: number;
  originalKb: number;
  width: number | null;
  height: number | null;
  storage: "supabase" | "data-url";
  warning?: string;
}

const slug = (name: string) =>
  name.toLowerCase().normalize("NFKD").replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "image";

/**
 * Compress (max 1600px, WebP q80 + 600px thumb q75) and upload to
 * Supabase Storage. Falls back to a compressed data URL with a warning
 * when Supabase env vars are missing, so local dev keeps working.
 */
export async function processAndUploadImage(
  input: Buffer,
  name: string,
  kind = "Products",
): Promise<ProcessedImage> {
  const sharp = await loadSharp();
  const originalKb = Math.round(input.length / 1024);
  const base = sharp(input).rotate(); // honour EXIF orientation
  const meta = await base.metadata();

  const main = await sharp(input).rotate()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  const thumb = await sharp(input).rotate()
    .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();

  const sizeKb = Math.round(main.length / 1024);
  const dims = { width: meta.width ?? null, height: meta.height ?? null };
  const sb = supabase();

  if (!sb) {
    return {
      url: `data:image/webp;base64,${main.toString("base64")}`,
      thumbUrl: null, sizeKb, originalKb, ...dims, storage: "data-url",
      warning: "Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing) — image stored as a compressed data URL in the database. Set the env vars for production.",
    };
  }

  const folder = slug(kind) || "products";
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const mainPath = `${folder}/${stamp}-${slug(name)}.webp`;
  const thumbPath = `${folder}/thumbs/${stamp}-${slug(name)}.webp`;

  const up = await sb.storage.from(bucket()).upload(mainPath, main, {
    contentType: "image/webp", cacheControl: "31536000", upsert: false,
  });
  if (up.error) throw new Error(`Supabase upload failed: ${up.error.message}`);

  // Thumbnail is best-effort; the main image is already safe.
  const upThumb = await sb.storage.from(bucket()).upload(thumbPath, thumb, {
    contentType: "image/webp", cacheControl: "31536000", upsert: false,
  });

  const pub = (p: string) => sb.storage.from(bucket()).getPublicUrl(p).data.publicUrl;
  return {
    url: pub(mainPath),
    thumbUrl: upThumb.error ? null : pub(thumbPath),
    sizeKb, originalKb, ...dims, storage: "supabase",
  };
}

/** Best-effort removal of a Supabase-hosted image (+ its thumb) by public URL. */
export async function deleteStoredImage(url: string): Promise<void> {
  const sb = supabase();
  if (!sb || !url.includes("/storage/v1/object/public/")) return;
  const marker = `/storage/v1/object/public/${bucket()}/`;
  const idx = url.indexOf(marker);
  if (idx < 0) return;
  const path = decodeURIComponent(url.slice(idx + marker.length));
  const parts = path.split("/");
  const thumbPath = [parts[0], "thumbs", ...parts.slice(1)].join("/");
  await sb.storage.from(bucket()).remove([path, thumbPath]).catch(() => undefined);
}

export interface UploadedBuffer {
  url: string;
  sizeKb: number;
  storage: "supabase" | "data-url";
  warning?: string;
}

/**
 * Upload an already-processed WebP buffer (e.g. a transparent cutout from
 * lib/cutout.ts) to Supabase Storage, with the same data-URL fallback as
 * processAndUploadImage when Supabase env vars are missing.
 */
export async function uploadProcessedBuffer(
  buffer: Buffer,
  name: string,
  kind = "Products",
): Promise<UploadedBuffer> {
  const sizeKb = Math.round(buffer.length / 1024);
  const sb = supabase();
  if (!sb) {
    return {
      url: `data:image/webp;base64,${buffer.toString("base64")}`,
      sizeKb,
      storage: "data-url",
      warning: "Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing) — image stored as a data URL in the database. Set the env vars for production.",
    };
  }
  const folder = slug(kind) || "products";
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `${folder}/${stamp}-${slug(name)}.webp`;
  const up = await sb.storage.from(bucket()).upload(path, buffer, {
    contentType: "image/webp", cacheControl: "31536000", upsert: false,
  });
  if (up.error) throw new Error(`Supabase upload failed: ${up.error.message}`);
  return {
    url: sb.storage.from(bucket()).getPublicUrl(path).data.publicUrl,
    sizeKb,
    storage: "supabase",
  };
}
