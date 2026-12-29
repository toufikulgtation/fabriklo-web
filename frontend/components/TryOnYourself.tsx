"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SIZES, formatTaka, type Product, type Size } from "@/lib/catalog";
import { useProducts } from "@/lib/use-storefront";
import { animateAddToBag } from "@/lib/fly-to-bag";

/**
 * AI Virtual Try-On — "See it on you".
 *
 * Shopper uploads their own photo, picks a dress, and the free
 * Hugging Face ZeroGPU model (via /api/try-on) generates a photo of
 * them wearing it. Half photos work for tops; bottoms need a
 * fuller photo. The photo is only sent for generation — it is not
 * saved on our server.
 */

type TryOnCategory = "tops" | "bottoms";

/* Two free engines while quality is being compared (29 Dec 2026):
   Qwen-Image-Edit (prompt-driven, expected better hands) vs the
   purpose-built FASHN VTON. Default Qwen; the toggle is for the
   comparison stage and can be removed once one engine wins. */
type TryOnEngine = "qwen" | "fashn";
const ENGINES: Array<{ id: TryOnEngine; label: string; note: string }> = [
  { id: "qwen", label: "Qwen", note: "New — better hands, slower" },
  { id: "fashn", label: "FASHN", note: "Faster, more try-ons a day" },
];

function categoryFor(product: Product): TryOnCategory | null {
  if (product.cat === "Tops" || product.cat === "Layers") return "tops";
  if (product.cat === "Bottoms") return "bottoms";
  return null; // Accessories cannot be tried on.
}

/**
 * Prepare the shopper photo in the browser before upload.
 * - The model canvas is portrait 576×864 (2:3). A wider photo gets
 *   centre-cropped to 2:3 so the model does not squash or crop it
 *   unpredictably; a taller photo is left alone (cropping the bottom
 *   could cut legs needed for bottoms).
 * - Long side capped at 1024px (never upscaled — upscaling adds no
 *   detail), JPEG quality 0.92 so fabric/hair texture survives.
 */
async function preparePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  }).catch(() => createImageBitmap(file).catch(() => null));
  if (!bitmap) return file;

  const targetRatio = 2 / 3; // width / height
  let sx = 0;
  let sw = bitmap.width;
  if (bitmap.width / bitmap.height > targetRatio) {
    sw = Math.round(bitmap.height * targetRatio);
    sx = Math.round((bitmap.width - sw) / 2);
  }
  const maxSide = 1024;
  const scale = Math.min(1, maxSide / Math.max(sw, bitmap.height));
  if (scale === 1 && sx === 0 && file.size < 900 * 1024) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, 0, sw, bitmap.height, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  return blob ?? file;
}

/**
 * Prepare the garment image: original product file at natural size
 * (never upscaled, never a thumbnail), composited onto white.
 * Product shots are transparent cutouts; sent as-is, the transparent
 * area can turn black inside the model pipeline and eat garment
 * edges/detail. Flat-lay garment photos the model was trained on sit
 * on a plain light background, so white matches that.
 * Returns null on any failure — the server then fetches the URL.
 */
async function prepareGarment(imgUrl: string): Promise<Blob | null> {
  try {
    const res = await fetch(imgUrl);
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return null;
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.95),
    );
  } catch {
    return null;
  }
}

export default function TryOnYourself() {
  const { products } = useProducts();
  const dresses = useMemo(
    () => products.filter((p) => categoryFor(p) !== null),
    [products],
  );

  const [photoPreview, setPhotoPreview] = useState("");
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [consent, setConsent] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [engine, setEngine] = useState<TryOnEngine>("qwen");
  const [resultUrl, setResultUrl] = useState("");
  const [resultEngine, setResultEngine] = useState<TryOnEngine>("qwen");
  const [resultProduct, setResultProduct] = useState<Product | null>(null);
  const [size, setSize] = useState<Size>("M");
  const [adding, setAdding] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const resultImg = useRef<HTMLImageElement>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const addLabel = useRef<HTMLSpanElement>(null);

  const selected = dresses.find((p) => p.id === selectedId) ?? null;
  const canRun = Boolean(photoBlob && selected && consent && !busy);

  useEffect(() => {
    if (!busy) return;
    setElapsed(0);
    const started = Date.now();
    const id = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => window.clearInterval(id);
  }, [busy]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      abortRef.current?.abort();
    };
    // Only on unmount; preview URL is revoked when replaced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function acceptFile(file: File | undefined | null) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please choose a JPG, PNG or WebP photo.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("Your photo is too large. Please use an image under 8 MB.");
      return;
    }
    setError("");
    const prepared = await preparePhoto(file);
    setPhotoBlob(prepared);
    setPhotoPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(prepared);
    });
    setResultUrl("");
    setResultProduct(null);
  }

  function removePhoto() {
    setPhotoBlob(null);
    setPhotoPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return "";
    });
    setResultUrl("");
    setResultProduct(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function runTryOn(seed?: number, productOverride?: Product) {
    const product = productOverride ?? selected;
    if (!photoBlob || !product || !consent || busy) return;
    const category = categoryFor(product);
    if (!category) return;
    setBusy(true);
    setError("");
    // Keep the current result on screen while regenerating with a
    // new seed; a fresh run clears it.
    if (seed === undefined) setResultUrl("");
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const form = new FormData();
      form.append("person", photoBlob, "person.jpg");
      const garment = await prepareGarment(product.img);
      if (garment) form.append("garment", garment, "garment.jpg");
      form.append("garmentUrl", product.img);
      form.append("category", category);
      form.append("engine", engine);
      if (seed !== undefined) form.append("seed", String(seed));
      const res = await fetch("/api/try-on", {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; imageUrl?: string; error?: string; engine?: string }
        | null;
      if (!res.ok || !data?.ok || !data.imageUrl) {
        setError(
          data?.error ||
            "Try-on could not finish. Please try again in a few minutes.",
        );
        return;
      }
      setResultUrl(data.imageUrl);
      setResultEngine(data.engine === "fashn" ? "fashn" : "qwen");
      setResultProduct(product);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Try-on cancelled. You can run it again whenever you are ready.");
      } else {
        setError("Network problem. Please check your connection and try again.");
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  async function downloadResult() {
    if (!resultUrl) return;
    try {
      const res = await fetch(resultUrl);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "fabriklo-try-on.jpg";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      window.open(resultUrl, "_blank", "noopener");
    }
  }

  async function addResultToBag() {
    if (!resultProduct || adding) return;
    setAdding(true);
    try {
      await animateAddToBag(
        [
          {
            id: resultProduct.id,
            size,
            qty: 1,
            sourceEl: resultImg.current,
            imgSrc: resultProduct.img,
          },
        ],
        {
          button: addBtn.current,
          labelEl: addLabel.current,
          toastLabel: `${resultProduct.name} · ${size}`,
        },
      );
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="pg-section tryon-section">
      <div className="wrap">
        <div className="tryon-head">
          <span className="label tryon-kicker">AI Try-On</span>
          <h2 className="display tryon-title">
            SEE IT ON <em>YOU.</em>
          </h2>
          <p className="tryon-sub">
            Upload your own photo, pick a dress, and AI shows it on you —
            your face, your body, our stitch.
          </p>
          <div className="tryon-engine" role="radiogroup" aria-label="Try-on engine">
            <span className="tryon-engine-label">Engine</span>
            {ENGINES.map((e) => (
              <button
                key={e.id}
                type="button"
                role="radio"
                aria-checked={engine === e.id}
                className={`tryon-engine-btn${engine === e.id ? " on" : ""}`}
                disabled={busy}
                onClick={() => setEngine(e.id)}
              >
                {e.label}
                <small>{e.note}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="tryon-card">
          {/* Step 1 — your photo */}
          <div className="tryon-step">
            <h3>
              <span className="tryon-step-n tryon-step-red">01</span> Your photo
            </h3>
            {photoPreview ? (
              <div className="tryon-photo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoPreview} alt="Your uploaded photo" />
                <div className="tryon-photo-actions">
                  <button
                    type="button"
                    className="tryon-mini"
                    onClick={() => fileInput.current?.click()}
                  >
                    Change photo
                  </button>
                  <button type="button" className="tryon-mini" onClick={removePhoto}>
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className={`tryon-drop${dragging ? " is-drag" : ""}`}
                onClick={() => fileInput.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void acceptFile(e.dataTransfer.files?.[0]);
                }}
              >
                <span className="tryon-drop-title">Upload your photo</span>
                <span className="tryon-drop-hint">
                  Tap to choose, or drag and drop. JPG, PNG or WebP, up to 8 MB.
                </span>
              </button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(e) => void acceptFile(e.target.files?.[0])}
            />
            <p className="tryon-guide">
              Half photo works for tops. Full-body photo works for bottoms and
              full outfits. For the sharpest result: front-facing, good light,
              plain background, and wear a plain fitted top — a bulky jacket or
              coat in your photo can leave traces on the result. Keep hair off
              your shoulders if you can.
            </p>
          </div>

          {/* Step 2 — pick a dress */}
          <div className="tryon-step">
            <h3>
              <span className="tryon-step-n tryon-step-green">02</span> Pick a dress
            </h3>
            <div className="tryon-grid" role="radiogroup" aria-label="Pick a dress">
              {dresses.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={p.id === selectedId}
                  className={`tryon-dress${p.id === selectedId ? " on" : ""}`}
                  onClick={() => setSelectedId(p.id)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.img} alt={p.name} loading="lazy" />
                  <span className="tryon-dress-name">{p.name}</span>
                  <span className="tryon-dress-meta">
                    {p.cat} · {formatTaka(p.price)}
                  </span>
                </button>
              ))}
            </div>
            {selected?.cat === "Bottoms" && (
              <p className="tryon-guide">
                Bottoms look best with a full-body photo where your legs are visible.
              </p>
            )}
          </div>

          {/* Consent + run */}
          <div className="tryon-run">
            <label className="tryon-consent">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                I agree my photo will be processed by an AI service to generate
                the try-on image.
              </span>
            </label>
            <p className="tryon-privacy">
              Your photo is only sent to generate the try-on. It is not saved on
              our server or in our database.
            </p>

            {busy ? (
              <div className="tryon-loading" role="status">
                <span className="tryon-stitch" aria-hidden="true" />
                <p>
                  Stitching it onto you… {elapsed}s
                  <small>
                    {engine === "qwen"
                      ? "Qwen engine is slower — the first run can take 1–3 minutes on the free GPU. Please keep this page open."
                      : "High-quality mode can take 30–90 seconds on the free GPU. Please keep this page open."}
                  </small>
                </p>
                <button
                  type="button"
                  className="tryon-mini"
                  onClick={() => abortRef.current?.abort()}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="pg-cta tryon-go"
                disabled={!canRun}
                onClick={() => void runTryOn()}
              >
                Try it on
              </button>
            )}
            {!busy && (!photoBlob || !selected || !consent) && (
              <p className="tryon-hint">
                {!photoBlob
                  ? "Upload your photo to start."
                  : !selected
                    ? "Now pick a dress."
                    : "Tick the consent box to continue."}
              </p>
            )}
            {error && (
              <div className="tryon-error" role="alert">
                <p>{error}</p>
                <button
                  type="button"
                  className="tryon-mini"
                  disabled={!canRun}
                  onClick={() => void runTryOn()}
                >
                  Try again
                </button>
              </div>
            )}
          </div>

          {/* Result */}
          {resultUrl && resultProduct && (
            <div className="tryon-result">
              <h3>
                <span className="tryon-step-n tryon-step-magenta">03</span> On you
              </h3>
              <div className="tryon-compare">
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoPreview} alt="Your original photo" />
                  <figcaption>Before</figcaption>
                </figure>
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    ref={resultImg}
                    src={resultUrl}
                    alt={`You wearing ${resultProduct.name}`}
                  />
                  <figcaption>
                    After — {resultProduct.name} ·{" "}
                    {resultEngine === "qwen" ? "Qwen" : "FASHN"}
                  </figcaption>
                </figure>
              </div>
              <p className="tryon-guide">
                AI preview — the dress is redrawn by AI, so small details like
                pockets, buttons and print can differ from the real piece.
                Not happy with this one? Generate again — every run is a
                little different.
              </p>
              <div className="tryon-result-actions">
                <div className="tryon-sizes" aria-label="Choose size">
                  {SIZES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={s === size ? "on" : ""}
                      onClick={() => setSize(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <button
                  ref={addBtn}
                  type="button"
                  className="pg-cta"
                  disabled={adding}
                  onClick={() => void addResultToBag()}
                >
                  <span ref={addLabel}>
                    Add to Bag · {formatTaka(resultProduct.price)}
                  </span>
                </button>
                <button
                  type="button"
                  className="pg-ghost"
                  disabled={busy}
                  onClick={() =>
                    void runTryOn(
                      Math.floor(Math.random() * 2_147_483_647),
                      resultProduct,
                    )
                  }
                >
                  Generate again
                </button>
                <button type="button" className="pg-ghost" onClick={() => void downloadResult()}>
                  Download photo
                </button>
                <button
                  type="button"
                  className="pg-ghost"
                  onClick={() => {
                    setResultUrl("");
                    setResultProduct(null);
                    setSelectedId("");
                  }}
                >
                  Try another dress
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
