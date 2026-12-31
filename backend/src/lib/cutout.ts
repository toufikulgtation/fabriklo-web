import { loadSharp } from "./sharp.js";

/**
 * Automatic product cutout (transparent background) for media uploads.
 *
 * Engine order (CUTOUT_ENGINE=auto|imgly|corner|off, default auto):
 *  1. @imgly/background-removal-node — real ML matting, loaded with a
 *     dynamic import ONLY if the optional dependency is installed.
 *     First run downloads/loads its ONNX model (~40MB "small", the
 *     default here; CUTOUT_MODEL=medium for the ~80MB model), so the
 *     first cutout is slow. CUTOUT_TIMEOUT_MS caps the wait.
 *  2. Corner-colour removal with sharp — samples the four corners and
 *     makes pixels close to that colour transparent (feathered). Works
 *     well on plain studio backgrounds, badly on busy photos.
 *  3. If neither produces a believable cutout, this returns
 *     method:"none" with a warning and NO buffer — the caller keeps the
 *     original image. A cutout is never faked.
 *
 * Successful output is trimmed to the subject, centre-padded with
 * transparency (~4% each side) and encoded as WebP with alpha.
 */

export type CutoutMethod = "imgly" | "corner-color" | "existing-alpha" | "none";

export interface CutoutResult {
  /** Transparent WebP buffer; null when method is "none". */
  buffer: Buffer | null;
  method: CutoutMethod;
  warning: string | null;
  width: number | null;
  height: number | null;
  /** Share of fully/nearly transparent pixels in the result (0..1). */
  transparentRatio: number | null;
}

const MAX_DIM = 1600;

function envEngine(): "auto" | "imgly" | "corner" | "off" {
  const v = (process.env.CUTOUT_ENGINE || "auto").trim().toLowerCase();
  return v === "imgly" || v === "corner" || v === "off" ? v : "auto";
}

function timeoutMs(): number {
  const n = Number(process.env.CUTOUT_TIMEOUT_MS);
  return Number.isFinite(n) && n >= 5000 ? Math.trunc(n) : 120_000;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Trim transparent border, centre-pad, cap size, encode WebP+alpha. */
async function finishCutout(rgbaPng: Buffer): Promise<Omit<CutoutResult, "method" | "warning">> {
  const sharp = await loadSharp();
  let trimmed: Buffer;
  try {
    trimmed = await sharp(rgbaPng).trim({ threshold: 10 }).png().toBuffer();
  } catch {
    trimmed = rgbaPng; // trim fails when (almost) everything is transparent
  }
  const meta = await sharp(trimmed).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h) throw new Error("Cutout produced an empty image.");
  const padX = Math.max(8, Math.round(w * 0.04));
  const padY = Math.max(8, Math.round(h * 0.04));
  const out = await sharp(trimmed)
    .extend({
      top: padY, bottom: padY, left: padX, right: padX,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .resize({ width: MAX_DIM, height: MAX_DIM, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88, alphaQuality: 100, effort: 4 })
    .toBuffer();
  const outMeta = await sharp(out).metadata();
  return {
    buffer: out,
    width: outMeta.width ?? null,
    height: outMeta.height ?? null,
    transparentRatio: await transparentRatio(out),
  };
}

async function transparentRatio(image: Buffer): Promise<number | null> {
  const sharp = await loadSharp();
  try {
    const { data, info } = await sharp(image)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixels = info.width * info.height;
    if (!pixels) return null;
    let clear = 0;
    for (let i = 3; i < data.length; i += info.channels) {
      if (data[i] < 16) clear += 1;
    }
    return Math.round((clear / pixels) * 1000) / 1000;
  } catch {
    return null;
  }
}

/** ML matting via the optional @imgly/background-removal-node package. */
async function imglyCutout(input: Buffer): Promise<Buffer> {
  const sharp = await loadSharp();
  // Variable specifier: TypeScript/bundlers must not require the optional
  // package at build time; a missing install throws here and is caught.
  const specifier = "@imgly/background-removal-node";
  const mod = (await import(specifier)) as {
    removeBackground?: (
      source: Blob,
      config?: Record<string, unknown>,
    ) => Promise<Blob>;
    default?: { removeBackground?: unknown };
  };
  const removeBackground =
    mod.removeBackground ??
    (mod.default?.removeBackground as typeof mod.removeBackground);
  if (typeof removeBackground !== "function") {
    throw new Error("@imgly/background-removal-node has no removeBackground export.");
  }
  const png = await sharp(input)
    .rotate()
    .resize({ width: MAX_DIM, height: MAX_DIM, fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  const model = (process.env.CUTOUT_MODEL || "small").trim().toLowerCase() === "medium"
    ? "medium"
    : "small";
  const blob = await withTimeout(
    removeBackground(new Blob([new Uint8Array(png)], { type: "image/png" }), {
      model,
      output: { format: "image/png", type: "foreground", quality: 1 },
    }),
    timeoutMs(),
    "Background removal",
  );
  return Buffer.from(await blob.arrayBuffer());
}

/**
 * Corner-colour removal: average each corner patch, take the median
 * colour, fade alpha out for pixels near it. Throws when the corners
 * disagree too much or almost nothing/nothing-but-subject is removed —
 * a busy photo must fail honestly instead of eating the product.
 */
async function cornerColourCutout(input: Buffer): Promise<Buffer> {
  const sharp = await loadSharp();
  const { data, info } = await sharp(input)
    .rotate()
    .resize({ width: MAX_DIM, height: MAX_DIM, fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels } = info;
  if (w < 8 || h < 8) throw new Error("Image is too small for a cutout.");

  const patch = Math.max(2, Math.min(12, Math.floor(Math.min(w, h) * 0.03)));
  const corners: Array<[number, number]> = [
    [0, 0], [w - patch, 0], [0, h - patch], [w - patch, h - patch],
  ];
  const samples = corners.map(([cx, cy]) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = cy; y < cy + patch; y += 1) {
      for (let x = cx; x < cx + patch; x += 1) {
        const i = (y * w + x) * channels;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
      }
    }
    return [r / n, g / n, b / n] as const;
  });
  const median = (vals: number[]) => [...vals].sort((a, b) => a - b)[Math.floor(vals.length / 2)];
  const bg = [0, 1, 2].map((c) => median(samples.map((s) => s[c])));
  const cornerSpread = Math.max(
    ...samples.map((s) => Math.hypot(s[0] - bg[0], s[1] - bg[1], s[2] - bg[2])),
  );
  if (cornerSpread > 90) {
    throw new Error(
      "Background is not a plain colour (corners differ too much) — corner-colour cutout would damage the product.",
    );
  }

  const NEAR = 30; // fully transparent at/below this colour distance
  const FAR = 78; // fully opaque at/above it; feathered between
  const out = Buffer.from(data);
  let clear = 0;
  const pixels = w * h;
  for (let p = 0; p < pixels; p += 1) {
    const i = p * channels;
    const dist = Math.hypot(out[i] - bg[0], out[i + 1] - bg[1], out[i + 2] - bg[2]);
    if (dist <= NEAR) {
      out[i + 3] = 0;
      clear += 1;
    } else if (dist < FAR) {
      const keep = (dist - NEAR) / (FAR - NEAR);
      out[i + 3] = Math.round(out[i + 3] * keep);
      if (out[i + 3] < 16) clear += 1;
    }
  }
  const ratio = clear / pixels;
  if (ratio < 0.02) {
    throw new Error("Almost no background matched the corner colour — cutout skipped.");
  }
  if (ratio > 0.97) {
    throw new Error("Cutout would remove nearly the whole image — skipped to protect the product.");
  }
  return sharp(out, { raw: { width: w, height: h, channels } }).png().toBuffer();
}

/**
 * Try to produce a transparent cutout. Never throws: on failure the
 * result is method:"none", buffer:null and a human-readable warning.
 */
export async function makeCutout(input: Buffer): Promise<CutoutResult> {
  const sharp = await loadSharp();
  const engine = envEngine();
  if (engine === "off") {
    return {
      buffer: null, method: "none", width: null, height: null, transparentRatio: null,
      warning: "Cutout is disabled (CUTOUT_ENGINE=off). Original image kept.",
    };
  }

  const notes: string[] = [];
  try {
    // Already transparent? Just trim/pad/compress — no removal needed.
    const meta = await sharp(input).metadata();
    if (meta.hasAlpha) {
      const ratio = await transparentRatio(input);
      if (ratio !== null && ratio > 0.05 && ratio < 0.98) {
        const png = await sharp(input).rotate().png().toBuffer();
        const done = await finishCutout(png);
        return { ...done, method: "existing-alpha", warning: null };
      }
    }
  } catch {
    /* fall through to the engines */
  }

  if (engine === "auto" || engine === "imgly") {
    try {
      const png = await imglyCutout(input);
      const done = await finishCutout(png);
      if (done.transparentRatio !== null &&
          (done.transparentRatio < 0.01 || done.transparentRatio > 0.99)) {
        throw new Error("ML cutout removed too little/too much of the image.");
      }
      return { ...done, method: "imgly", warning: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notes.push(
        /cannot find|ERR_MODULE_NOT_FOUND|Failed to load/i.test(msg)
          ? "@imgly/background-removal-node is not installed (optional dependency) — run npm install in backend/ to enable ML cutouts."
          : `ML background removal failed: ${msg}`,
      );
      if (engine === "imgly") {
        return {
          buffer: null, method: "none", width: null, height: null, transparentRatio: null,
          warning: `${notes.join(" ")} Original image kept.`,
        };
      }
    }
  }

  try {
    const png = await cornerColourCutout(input);
    const done = await finishCutout(png);
    return {
      ...done,
      method: "corner-color",
      warning: notes.length
        ? `${notes.join(" ")} Used corner-colour removal instead — check edges before publishing.`
        : "Corner-colour removal used (plain backgrounds only) — check edges before publishing.",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      buffer: null, method: "none", width: null, height: null, transparentRatio: null,
      warning: `${[...notes, msg].join(" ")} Original image kept — no cutout was made.`,
    };
  }
}
