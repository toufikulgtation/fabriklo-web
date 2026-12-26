"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SIZES, byId, formatTaka, type Product, type Size } from "@/lib/catalog";
import { isBagFlightBusy } from "@/lib/bag-choreography";

export type FitCategory = "Tops" | "Outerwear" | "Bottoms" | "Shoes" | "Accessories";
export type FitGender = "male" | "female";

interface EquippedState {
  top: string | null;
  outerwear: string | null;
  bottom: string | null;
  shoes: string | null;
  cap: string | null;
  tote: string | null;
}

const FIT_CATEGORIES: readonly FitCategory[] = [
  "Tops",
  "Outerwear",
  "Bottoms",
  "Shoes",
  "Accessories",
] as const;

const CATEGORY_PRODUCTS: Record<FitCategory, readonly string[]> = {
  Tops: ["tee", "sweatshirt", "polo", "knit", "stripe"],
  Outerwear: ["hoodie", "overshirt", "denim"],
  Bottoms: ["cargo"],
  Shoes: ["sneakers"],
  Accessories: ["cap", "tote"],
};


/**
 * Worn-model photos (live-site technique): every piece has a full model
 * photo per gender — same pose/background, garment worn naturally — in
 * public/images/fit/fit-<gender>-<id>.jpg. Selecting a piece crossfades
 * the whole photo, so nothing looks like a flat sticker overlay.
 * Photos are single-garment, so the stage shows the most recently chosen
 * equipped piece (wornId); the equipped set still drives Full Fit pricing.
 */
const WORN_IDS = [
  "tee","sweatshirt","polo","knit","stripe","hoodie","overshirt","denim",
  "cargo","cap","tote","sneakers",
] as const;

function wornPhoto(gender: FitGender, id: string | null): string {
  return id
    ? `/images/fit/fit-${gender}-${id}.jpg`
    : `/images/fit-model-${gender}.jpg`;
}

function fallbackWorn(equipped: EquippedState): string | null {
  return (
    equipped.outerwear ?? equipped.top ?? equipped.bottom ??
    equipped.cap ?? equipped.tote ?? equipped.shoes ?? null
  );
}

const EMPTY_EQUIPPED: EquippedState = {
  top: null,
  outerwear: null,
  bottom: null,
  shoes: null,
  cap: null,
  tote: null,
};

const CURATED_OUTFITS: readonly EquippedState[] = [
  { top: "tee", outerwear: null, bottom: "cargo", shoes: "sneakers", cap: "cap", tote: null },
  { top: "polo", outerwear: "overshirt", bottom: "cargo", shoes: null, cap: null, tote: "tote" },
  { top: null, outerwear: "hoodie", bottom: "cargo", shoes: "sneakers", cap: "cap", tote: null },
  { top: "stripe", outerwear: "denim", bottom: "cargo", shoes: null, cap: null, tote: "tote" },
  { top: "knit", outerwear: null, bottom: "cargo", shoes: "sneakers", cap: null, tote: null },
];

function slotForProduct(id: string): keyof EquippedState {
  if (id === "cargo") return "bottom";
  if (id === "sneakers") return "shoes";
  if (id === "cap") return "cap";
  if (id === "tote") return "tote";
  if (id === "hoodie" || id === "overshirt" || id === "denim") return "outerwear";
  return "top";
}

interface FitRoomProps {
  bagCount: number;
  onOpenBag: () => void;
  onToast: (message: string, boldPrefix?: string) => void;
  onAddBatchWithBagDrop: (opts: {
    entries: Array<{
      id: string;
      size: Size;
      qty?: number;
      sourceEl: Element | null;
      onDetach?: () => void;
    }>;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
    addingLabel?: string;
    doneLabel?: string;
  }) => Promise<boolean>;
}

export default function FitRoom({
  bagCount,
  onOpenBag,
  onToast,
  onAddBatchWithBagDrop,
}: FitRoomProps) {
  const [gender, setGender] = useState<FitGender>("male");
  const [activeCat, setActiveCat] = useState<FitCategory>("Tops");
  const [equipped, setEquipped] = useState<EquippedState>({
    ...EMPTY_EQUIPPED,
    top: "tee",
  });
  const [selectedId, setSelectedId] = useState<string>("tee");
  const [wornId, setWornId] = useState<string | null>("tee");
  const [prevPhoto, setPrevPhoto] = useState<string | null>(null);
  const [size, setSize] = useState<Size>("M");
  const [outfitIdx, setOutfitIdx] = useState(0);

  const addBtnRef = useRef<HTMLButtonElement | null>(null);
  const addLabelRef = useRef<HTMLSpanElement | null>(null);
  const dockThumbRef = useRef<HTMLImageElement | null>(null);

  // Preload every worn photo so swaps crossfade instantly, no flash.
  useEffect(() => {
    (["male", "female"] as const).forEach((g) => {
      const base = new Image();
      base.src = wornPhoto(g, null);
      WORN_IDS.forEach((id) => {
        const img = new Image();
        img.src = wornPhoto(g, id);
      });
    });
  }, []);

  const currentPhoto = wornPhoto(gender, wornId);
  const lastPhotoRef = useRef(currentPhoto);
  useEffect(() => {
    if (lastPhotoRef.current !== currentPhoto) {
      setPrevPhoto(lastPhotoRef.current);
      lastPhotoRef.current = currentPhoto;
      const t = window.setTimeout(() => setPrevPhoto(null), 650);
      return () => window.clearTimeout(t);
    }
  }, [currentPhoto]);

  const categoryIds = CATEGORY_PRODUCTS[activeCat];
  const selectedProduct: Product = byId(selectedId);


  const equippedIds = useMemo(() => {
    const list: string[] = [];
    (["bottom", "top", "outerwear", "cap", "tote", "shoes"] as const).forEach(
      (k) => {
        if (equipped[k]) list.push(equipped[k]!);
      }
    );
    return list;
  }, [equipped]);

  const isEquipped = (id: string) => equipped[slotForProduct(id)] === id;

  const toggleTryOn = (product: Product) => {
    const slot = slotForProduct(product.id);
    setSelectedId(product.id);
    const already = equipped[slot] === product.id;
    const next = { ...equipped, [slot]: already ? null : product.id };
    if (slot === "top" && !already && equipped.outerwear === "hoodie") {
      next.outerwear = null;
    }
    setEquipped(next);
    // Stage shows the piece just put on; taking it off falls back to the
    // next equipped layer, then to the base model photo.
    setWornId(already ? fallbackWorn(next) : product.id);
  };

  const handleCategoryChange = (cat: FitCategory) => {
    setActiveCat(cat);
    const first = CATEGORY_PRODUCTS[cat][0];
    if (first) setSelectedId(first);
  };

  const handleShuffle = () => {
    const nextIdx = (outfitIdx + 1) % CURATED_OUTFITS.length;
    setOutfitIdx(nextIdx);
    const outfit = CURATED_OUTFITS[nextIdx];
    setEquipped({ ...outfit });
    setWornId(fallbackWorn(outfit));
    const focus = outfit.outerwear ?? outfit.top ?? outfit.bottom ?? "tee";
    setSelectedId(focus);
    onToast("Full outfit styled — tap any piece to tweak it", `Look 0${nextIdx + 1}`);
  };

  const handleClear = () => {
    setEquipped({ ...EMPTY_EQUIPPED });
    setWornId(null);
    onToast("Cleared back to base white tee & trousers");
  };

  const handleAddSelected = async () => {
    if (isBagFlightBusy()) return;
    const ok = await onAddBatchWithBagDrop({
      entries: [
        {
          id: selectedProduct.id,
          size,
          sourceEl: dockThumbRef.current,
        },
      ],
      button: addBtnRef.current,
      labelEl: addLabelRef.current,
      addingLabel: "Adding…",
      doneLabel: "In Bag ✓",
    });
    if (ok) {
      onToast(`· Size ${size} added from Fit Room`, selectedProduct.name);
      window.setTimeout(() => {
        addBtnRef.current?.classList.remove("is-done");
        if (addLabelRef.current) addLabelRef.current.textContent = "Add to Bag";
      }, 1400);
    }
  };

  const handleAddFullFit = async () => {
    if (isBagFlightBusy() || !equippedIds.length) return;
    const ok = await onAddBatchWithBagDrop({
      entries: equippedIds.map((id) => ({
        id,
        size,
        sourceEl: dockThumbRef.current,
      })),
      button: addBtnRef.current,
      labelEl: addLabelRef.current,
      addingLabel: "Adding Fit…",
      doneLabel: "Fit Added ✓",
    });
    if (ok) {
      onToast(`${equippedIds.length} pieces added to your bag`, "Complete Fit");
      window.setTimeout(() => {
        addBtnRef.current?.classList.remove("is-done");
        if (addLabelRef.current) addLabelRef.current.textContent = "Add to Bag";
      }, 1500);
    }
  };

  const equippedTotal = equippedIds.reduce((sum, id) => sum + byId(id).price, 0);

  return (
    <section className="fit-sec" id="fit" aria-label="Virtual Fitting Room">
      <div className="wrap fit-wrap">
        <header className="fit-head">
          <div>
            <p className="label fit-kicker">Virtual try-on — worn, not pasted</p>
            <h2 className="display fit-title">The Fit Room</h2>
          </div>
          <p className="fit-intro">
            Pick a piece and see it on the model, exactly as it sits.
            Build the full fit, then take it all to your bag.
          </p>
        </header>

        <div className="fit-layout">
          {/* Left: model + categories + outfit summary */}
          <aside className="fit-side">
            <div className="fit-block">
              <p className="label fit-block-label">Model</p>
              <div className="fit-gender" role="group" aria-label="Choose model">
                {(["male", "female"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={gender === g}
                    className={gender === g ? "on" : undefined}
                    onClick={() => setGender(g)}
                  >
                    {g === "male" ? "Male" : "Female"}
                  </button>
                ))}
              </div>
            </div>

            <nav className="fit-block" aria-label="Try-on categories">
              <p className="label fit-block-label">Category</p>
              <div className="fit-cats" role="tablist" aria-label="Try-on categories">
                {FIT_CATEGORIES.map((cat, i) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={activeCat === cat}
                    className={`fit-cat${activeCat === cat ? " on" : ""}`}
                    onClick={() => handleCategoryChange(cat)}
                  >
                    <span className="fit-cat-num">{String(i + 1).padStart(2, "0")}</span>
                    <span className="fit-cat-name">{cat}</span>
                    <span className="fit-cat-count">
                      {CATEGORY_PRODUCTS[cat].length}
                    </span>
                  </button>
                ))}
              </div>
            </nav>

            <div className="fit-block fit-outfit">
              <p className="label fit-block-label">
                Your fit{equippedIds.length > 0 ? ` — ${equippedIds.length} piece${equippedIds.length > 1 ? "s" : ""}` : ""}
              </p>
              {equippedIds.length > 0 ? (
                <ul className="fit-chips">
                  {equippedIds.map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        className="fit-chip"
                        onClick={() => toggleTryOn(byId(id))}
                        aria-label={`Remove ${byId(id).name} from your fit`}
                        title="Remove"
                      >
                        {byId(id).short}
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="fit-empty">Nothing on yet — pick a piece.</p>
              )}
              <div className="fit-text-actions">
                <button type="button" onClick={handleShuffle}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></svg>
                  Style a look
                </button>
                <button type="button" onClick={handleClear}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
                  Clear
                </button>
                <button type="button" onClick={onOpenBag}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12.2a1.8 1.8 0 0 1-1.8 1.8H8A1.8 1.8 0 0 1 6.2 20.2L5 8Z" /><path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10" /></svg>
                  Bag{bagCount > 0 ? ` (${bagCount})` : ""}
                </button>
              </div>
            </div>
          </aside>

          {/* Centre: model stage + purchase bar */}
          <div className="fit-main">
            <figure className="fit-stage">
              <span className="fit-corner tl" aria-hidden="true" />
              <span className="fit-corner tr" aria-hidden="true" />
              <span className="fit-corner bl" aria-hidden="true" />
              <span className="fit-corner br" aria-hidden="true" />
              {prevPhoto && prevPhoto !== currentPhoto && (
                <img
                  className="fit-photo fit-photo-prev"
                  src={prevPhoto}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                />
              )}
              <img
                key={currentPhoto}
                className="fit-photo fit-photo-current"
                src={currentPhoto}
                alt={`${gender === "male" ? "Male" : "Female"} model wearing ${
                  wornId ? byId(wornId).name : "base outfit"
                }`}
                draggable={false}
              />
              <figcaption className="fit-stage-tag">
                <span>{wornId ? byId(wornId).name : "Base outfit"}</span>
                <span>{gender === "male" ? "Male model" : "Female model"}</span>
              </figcaption>
            </figure>

            <div className="fit-buy">
              <div className="fit-sel-info">
                <span className="fit-sel-thumb">
                  <img
                    ref={dockThumbRef}
                    src={selectedProduct.img}
                    alt={selectedProduct.name}
                    draggable={false}
                  />
                </span>
                <div>
                  <b>{selectedProduct.name}</b>
                  <small>
                    {formatTaka(selectedProduct.price)} · Demo ·{" "}
                    {selectedProduct.colourName}
                  </small>
                </div>
                <span
                  className="fit-swatch"
                  style={{ background: selectedProduct.colourHex }}
                  aria-hidden="true"
                />
              </div>

              <div className="fit-sizes" role="group" aria-label="Choose size">
                {SIZES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={size === s}
                    className={size === s ? "sel" : undefined}
                    onClick={() => setSize(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="fit-buy-actions">
                {equippedIds.length > 1 && (
                  <button
                    type="button"
                    className="fit-full-btn"
                    onClick={() => void handleAddFullFit()}
                    title={`Add all ${equippedIds.length} equipped pieces`}
                  >
                    Full Fit · {formatTaka(equippedTotal)}
                  </button>
                )}
                <button
                  type="button"
                  className="fit-add-btn"
                  ref={addBtnRef}
                  onClick={() => void handleAddSelected()}
                >
                  <span ref={addLabelRef}>Add to Bag</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right: garment rail for the active category */}
          <div className="fit-rail" aria-label={`${activeCat} pieces`}>
            <p className="label fit-block-label fit-rail-label">
              {activeCat} — tap to try on
            </p>
            <div className="fit-rail-list">
              {categoryIds.map((id) => {
                const p = byId(id);
                const on = isEquipped(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={on}
                    className={`fit-piece${on ? " equipped" : ""}${
                      selectedId === id ? " sel" : ""
                    }`}
                    onClick={() => toggleTryOn(p)}
                    aria-label={`${on ? "Take off" : "Try on"} ${p.name}`}
                  >
                    <span className="fit-piece-img">
                      <img src={p.img} alt="" draggable={false} />
                      {on && <span className="fit-on-badge">On</span>}
                    </span>
                    <span className="fit-piece-meta">
                      <b>{p.name}</b>
                      <span>{formatTaka(p.price)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
