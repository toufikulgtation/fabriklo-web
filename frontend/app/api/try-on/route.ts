import { NextResponse } from "next/server";

/**
 * AI Virtual Try-On proxy — Hugging Face ZeroGPU Spaces, two engines:
 *  - "qwen"  : Qwen/Qwen-Image-Edit-2511 (official Qwen Space,
 *              Apache-2.0). General image-editing model driven by a
 *              text prompt. Added 29 Dec 2026 because the FASHN open
 *              model deformed hands/fingers in live tests; Qwen is
 *              expected to keep hands more natural. Trade-off: it can
 *              occasionally drift the face/pose, and its Space
 *              reserves 180 GPU-seconds per call, so the free daily
 *              ZeroGPU quota (~5 min) may cover only 1-2 Qwen runs.
 *  - "fashn" : fashn-ai/fashn-vton-1.5 (Apache-2.0), purpose-built
 *              try-on model, no prompt.
 * Engine is chosen per request (client toggle) or by TRYON_ENGINE
 * env (default "qwen" while the two are being compared).
 *
 * The browser posts the shopper photo + chosen garment image here; this
 * route uploads both to the Space, starts the job, waits on the SSE
 * stream, and returns the generated image URL.
 *
 * Why a proxy: no CORS guessing, and the optional HF_TOKEN stays
 * server-side (never NEXT_PUBLIC_). Without a token the calls are
 * anonymous and share the small anonymous ZeroGPU quota, so they can
 * fail with a quota error — that is surfaced honestly to the shopper.
 * With HF_TOKEN set (free HF account), calls use that account's own
 * daily ZeroGPU quota instead.
 *
 * The shopper photo is only forwarded for generation. It is not saved
 * on our server or in any database.
 */

// Try-on generation can take 20-60s on the free GPU. Local dev has no
// limit; on Vercel this asks for the longest window the plan allows
// (Hobby caps at 60s) — a timeout returns a clear error, never a fake.
export const maxDuration = 60;
export const runtime = "nodejs";

const FASHN_SPACE_HOST = "https://fashn-ai-fashn-vton-1-5.hf.space";
const QWEN_SPACE_HOST = "https://qwen-qwen-image-edit-2511.hf.space";

type TryOnEngine = "qwen" | "fashn";

function resolveEngine(raw: unknown): TryOnEngine {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (value === "qwen" || value === "fashn") return value;
  const env = (process.env.TRYON_ENGINE ?? "qwen").trim().toLowerCase();
  return env === "fashn" ? "fashn" : "qwen";
}
const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const CATEGORIES = new Set(["tops", "bottoms", "one-pieces"]);
// Whole request budget: uploads + queue + generation.
// FASHN at 50 timesteps needs headroom; Qwen cold start alone can
// take 1-3 minutes, so it gets a longer local budget. (On Vercel the
// platform cap in maxDuration still applies either way.)
const TOTAL_TIMEOUT_MS: Record<TryOnEngine, number> = {
  fashn: 150_000,
  qwen: 300_000,
};

/* Simple per-IP rate limit so the free quota is not burned by abuse.
   In-memory: resets on redeploy/restart, which is fine for this stage. */
const RATE_LIMIT = 10; // requests
const RATE_WINDOW_MS = 60 * 60 * 1000; // per hour
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

function authHeaders(): Record<string, string> {
  const token = process.env.HF_TOKEN?.trim();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/* Quality tuning (29 Dec 2026, after first live result looked soft and
   lost garment detail at 30 steps):
   - num_timesteps 50 = the model's "quality" profile (20 fast,
     30 balanced, 50 quality). More steps = finer fabric/pocket/button
     detail, but more GPU time, so the free daily ZeroGPU quota
     (~5 min) covers fewer try-ons (~10-15/day instead of ~15-20).
   - guidance_scale 2.0 (default 1.5, high-quality profile is 1.5-2.0):
     follows the garment more faithfully. Higher than ~2.5 risks colour
     saturation and artefacts, so we stop at 2.0.
   - segmentation_free stays true (maskless, model default): preserves
     body/hair. False masks the old clothing region, which can remove
     leftover artefacts from a bulky jacket but can also cut into hair
     and body when the mask is wrong.
   All three are env-tunable so they can be A/B tested without code
   changes: TRYON_TIMESTEPS, TRYON_GUIDANCE, TRYON_SEGMENTATION_FREE. */
function envNumber(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw) || raw <= 0) return fallback;
  return Math.min(max, Math.max(min, raw));
}

const TIMESTEPS = Math.round(envNumber("TRYON_TIMESTEPS", 50, 10, 50));
const GUIDANCE = envNumber("TRYON_GUIDANCE", 2.0, 1.0, 3.0);
const SEGMENTATION_FREE =
  (process.env.TRYON_SEGMENTATION_FREE ?? "true").trim().toLowerCase() !== "false";

/* Qwen tuning: the official Space UI defaults are 40 steps and true
   guidance 4.0 — keep those for the quality comparison. Fewer steps
   is faster but softer; env-tunable via TRYON_QWEN_STEPS /
   TRYON_QWEN_GUIDANCE. Height/width 256/256 is the Space's "auto"
   sentinel (its app.py converts that pair to None), so the output
   follows the person photo's aspect. rewrite_prompt MUST stay false:
   the Space's prompt polisher sends the photo to an external API and
   retries forever on failure. Our prompt below is already specific. */
const QWEN_STEPS = Math.round(envNumber("TRYON_QWEN_STEPS", 40, 10, 50));
const QWEN_GUIDANCE = envNumber("TRYON_QWEN_GUIDANCE", 4.0, 1.0, 10.0);

function qwenPrompt(category: string): string {
  const garment =
    category === "bottoms"
      ? "bottoms (trousers/pants)"
      : category === "one-pieces"
        ? "one-piece outfit"
        : "top";
  return (
    `Dress the person in the first image in the ${garment} from the ` +
    "second image, replacing only their current clothing. Keep the " +
    "person's face, hairstyle, hands and fingers, pose, body shape, " +
    "accessories and the background exactly the same. Match the " +
    "garment's colour, fabric, pockets, buttons and stitching from " +
    "the second image as closely as possible. Photorealistic, " +
    "natural fabric folds and lighting."
  );
}

function fail(message: string, status: number, code?: string) {
  return NextResponse.json({ ok: false, error: message, code }, { status });
}

/** Upload one image to a Space; returns its /tmp/gradio path. */
async function uploadToSpace(
  host: string,
  blob: Blob,
  filename: string,
  signal: AbortSignal,
): Promise<string> {
  const form = new FormData();
  form.append("files", blob, filename);
  const res = await fetch(`${host}/gradio_api/upload`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
    signal,
  });
  if (!res.ok) {
    throw new Error(`upload_failed_${res.status}`);
  }
  const data = (await res.json()) as unknown;
  const path = Array.isArray(data) ? data[0] : null;
  if (typeof path !== "string" || !path) throw new Error("upload_no_path");
  return path;
}

/** Fetch the garment image: remote URL (admin products) or site path. */
async function fetchGarment(
  garmentUrl: string,
  req: Request,
  signal: AbortSignal,
): Promise<{ blob: Blob; filename: string }> {
  const url = garmentUrl.startsWith("http://") || garmentUrl.startsWith("https://")
    ? garmentUrl
    : new URL(garmentUrl, req.url).toString();
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`garment_fetch_${res.status}`);
  const blob = await res.blob();
  if (blob.size > MAX_BYTES) throw new Error("garment_too_large");
  const name = url.split("/").pop()?.split("?")[0] || "garment.png";
  return { blob, filename: name };
}

/** Thrown when ZeroGPU rejects the job (quota exhausted / queue). */
class QuotaError extends Error {}

/**
 * Find the first generated-image URL inside a Gradio result payload.
 * FASHN returns [{url,path}]; Qwen returns a Gallery:
 * [[{image:{url,path},caption}], seed]. Walking the structure keeps
 * both shapes (and minor Space changes) working.
 */
function findImageUrl(value: unknown, host: string, depth = 0): string {
  if (depth > 6 || value === null || value === undefined) return "";
  if (typeof value === "string") {
    if (/^https?:\/\//.test(value)) return value;
    if (value.startsWith("/tmp/gradio/")) return `${host}/gradio_api/file=${value}`;
    return "";
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findImageUrl(item, host, depth + 1);
      if (found) return found;
    }
    return "";
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    // Prefer an explicit url/path on file-data objects.
    for (const key of ["url", "path", "image"]) {
      if (key in obj) {
        const found = findImageUrl(obj[key], host, depth + 1);
        if (found) return found;
      }
    }
    for (const item of Object.values(obj)) {
      const found = findImageUrl(item, host, depth + 1);
      if (found) return found;
    }
  }
  return "";
}

/**
 * Start a Gradio job on a Space and wait on its SSE stream.
 * Returns the generated image URL; throws QuotaError when ZeroGPU
 * rejects the job, Error otherwise.
 */
async function runSpaceJob(
  host: string,
  endpoint: string,
  data: unknown[],
  signal: AbortSignal,
): Promise<string> {
  const callRes = await fetch(`${host}/gradio_api/call/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ data }),
    signal,
  });
  if (!callRes.ok) {
    if (callRes.status === 429 || callRes.status === 403) throw new QuotaError();
    throw new Error(`call_failed_${callRes.status}`);
  }
  const { event_id: eventId } = (await callRes.json()) as { event_id?: string };
  if (!eventId) throw new Error("call_no_event_id");

  const streamRes = await fetch(
    `${host}/gradio_api/call/${endpoint}/${encodeURIComponent(eventId)}`,
    { headers: authHeaders(), signal },
  );
  if (!streamRes.ok || !streamRes.body) {
    throw new Error(`stream_failed_${streamRes.status}`);
  }

  const reader = streamRes.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const chunk = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      let event = "";
      let dataText = "";
      for (const line of chunk.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataText += line.slice(5).trim();
      }
      if (event === "complete") {
        try {
          return findImageUrl(JSON.parse(dataText), host);
        } catch {
          return "";
        }
      }
      if (event === "error") {
        // ZeroGPU returns a bare error event when the free quota is
        // exhausted or the queue rejects the job.
        throw new QuotaError();
      }
    }
  }
  return "";
}

export async function POST(req: Request) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  if (rateLimited(ip)) {
    return fail(
      "Too many try-on requests from this connection. Please wait a while and try again.",
      429,
      "rate_limited",
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("Could not read the uploaded photo. Please try again.", 400, "bad_form");
  }

  const person = form.get("person");
  const garmentFile = form.get("garment");
  const garmentUrl = form.get("garmentUrl");
  const category = form.get("category");
  const engine = resolveEngine(form.get("engine"));
  // Optional seed: the client sends a fresh random seed on
  // "Generate again" — same photo/dress, different result.
  const seedRaw = Number(form.get("seed"));
  const seed =
    Number.isInteger(seedRaw) && seedRaw >= 0 && seedRaw <= 2_147_483_647
      ? seedRaw
      : 42;

  if (!(person instanceof Blob) || person.size === 0) {
    return fail("Please upload your photo first.", 400, "no_photo");
  }
  if (person.size > MAX_BYTES) {
    return fail("Your photo is too large. Please use an image under 8 MB.", 400, "photo_too_large");
  }
  if (person.type && !ALLOWED_TYPES.has(person.type)) {
    return fail("Please upload a JPG, PNG or WebP photo.", 400, "bad_photo_type");
  }
  const hasGarmentFile = garmentFile instanceof Blob && garmentFile.size > 0;
  if (hasGarmentFile && garmentFile.size > MAX_BYTES) {
    return fail("That dress image is too large.", 400, "garment_too_large");
  }
  if (!hasGarmentFile && (typeof garmentUrl !== "string" || !garmentUrl)) {
    return fail("Please pick a dress to try on.", 400, "no_garment");
  }
  if (typeof category !== "string" || !CATEGORIES.has(category)) {
    return fail("That dress category cannot be tried on.", 400, "bad_category");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TOTAL_TIMEOUT_MS[engine]);
  // Also stop when the shopper cancels / disconnects.
  const onClientAbort = () => controller.abort();
  req.signal.addEventListener("abort", onClientAbort);

  try {
    // Prefer the garment blob prepared by the client (original product
    // image composited onto white — see TryOnYourself.prepareGarment).
    // Fall back to fetching the product image URL untouched: the
    // original full-size file, never a thumbnail or recompressed copy.
    const garment = hasGarmentFile
      ? { blob: garmentFile as Blob, filename: "garment.jpg" }
      : await fetchGarment(garmentUrl as string, req, controller.signal);
    const host = engine === "qwen" ? QWEN_SPACE_HOST : FASHN_SPACE_HOST;
    const [personPath, garmentPath] = await Promise.all([
      uploadToSpace(host, person, "person.jpg", controller.signal),
      uploadToSpace(host, garment.blob, garment.filename, controller.signal),
    ]);
    const fileData = (path: string) => ({
      path,
      meta: { _type: "gradio.FileData" },
    });

    const resultUrl =
      engine === "qwen"
        ? await runSpaceJob(
            host,
            "infer",
            [
              // Gallery input: person first, garment reference second.
              [
                { image: fileData(personPath), caption: null },
                { image: fileData(garmentPath), caption: null },
              ],
              qwenPrompt(category as string),
              seed,
              false, // randomize_seed — seed above controls regeneration
              QWEN_GUIDANCE,
              QWEN_STEPS,
              256, // height — 256/256 = auto size in this Space
              256, // width
              false, // rewrite_prompt — see QWEN_STEPS comment, must stay off
            ],
            controller.signal,
          )
        : await runSpaceJob(
            host,
            "try_on",
            [
              fileData(personPath),
              fileData(garmentPath),
              category,
              // Fabriklo product shots are flat cutouts, not on-model photos.
              "flat-lay",
              TIMESTEPS, // num_timesteps — 50 = quality profile
              GUIDANCE, // guidance_scale — 2.0 follows garment detail closer
              seed,
              SEGMENTATION_FREE,
            ],
            controller.signal,
          );

    if (!resultUrl) {
      return fail(
        "The try-on did not finish. Please try again with a clear, front-facing photo.",
        502,
        "no_result",
      );
    }
    return NextResponse.json({ ok: true, imageUrl: resultUrl, engine });
  } catch (err) {
    if (err instanceof QuotaError) {
      return fail(
        "Free try-on limit reached for today. Please try again later.",
        429,
        "quota",
      );
    }
    if (controller.signal.aborted) {
      return fail(
        "The free GPU is taking too long right now. Please try again in a few minutes.",
        504,
        "timeout",
      );
    }
    console.error("[try-on]", err instanceof Error ? err.message : err);
    return fail(
      "Try-on is unavailable right now. Please try again later.",
      502,
      "upstream",
    );
  } finally {
    clearTimeout(timer);
    req.signal.removeEventListener("abort", onClientAbort);
  }
}
