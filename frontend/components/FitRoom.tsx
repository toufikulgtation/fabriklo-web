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
  const [shownPhoto, setShownPhoto] = useState<string>(() => wornPhoto("male", "tee"));
  const [incomingPhoto, setIncomingPhoto] = useState<string | null>(null);
  const [changePhase, setChangePhase] = useState<"idle" | "stitching" | "reveal">("idle");
  const changeTokenRef = useRef(0);
  const [size, setSize] = useState<Size>("M");
  const [outfitIdx, setOutfitIdx] = useState(0);
  const [shift, setShift] = useState(0);
  const swipeRef = useRef<{x:number;y:number}|null>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({x:0,y:0});
  const [hoverZoom, setHoverZoom] = useState(false);
  const dragRef = useRef<{x:number;y:number;px:number;py:number;moved:boolean}|null>(null);
  const stageRef = useRef<HTMLDivElement|null>(null);
  const effectiveZoom = hoverZoom && zoom===1 ? 1.9 : zoom;
  const resetZoom=()=>{setZoom(1);setPan({x:0,y:0});setHoverZoom(false)};
  const clampPan=(x:number,y:number,z:number)=>{const m=140*(z-1);return{x:Math.max(-m,Math.min(m,x)),y:Math.max(-m,Math.min(m,y))}};
  const onStageMove=(e:React.PointerEvent)=>{
    const r=stageRef.current?.getBoundingClientRect(); if(!r) return;
    if(dragRef.current && zoom>1){const dx=e.clientX-dragRef.current.x, dy=e.clientY-dragRef.current.y; if(Math.abs(dx)+Math.abs(dy)>4) dragRef.current.moved=true; setPan(clampPan(dragRef.current.px+dx,dragRef.current.py+dy,zoom)); return;}
    if(e.pointerType==='mouse' && zoom===1){setHoverZoom(true); const ox=((e.clientX-r.left)/r.width-.5)*2, oy=((e.clientY-r.top)/r.height-.5)*2; setPan(clampPan(-ox*90,-oy*110,1.9));}
  };
  const onStageDown=(e:React.PointerEvent)=>{dragRef.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y,moved:false}; (e.target as Element).setPointerCapture?.(e.pointerId)};
  const onStageUp=()=>{const d=dragRef.current; dragRef.current=null; if(d && !d.moved){ if(zoom===1){setZoom(2.3);setHoverZoom(false)} else resetZoom(); }};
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

  // Dress-change transition: brief "stitching" loading over the current
  // photo, then the preloaded new photo is revealed top-to-bottom behind a
  // red stitch scan line. Rapid clicks: token makes the latest choice win.
  useEffect(() => {
    if (currentPhoto === shownPhoto && !incomingPhoto) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShownPhoto(currentPhoto);
      setIncomingPhoto(null);
      setChangePhase("idle");
      return;
    }
    const token = ++changeTokenRef.current;
    setIncomingPhoto(null);
    setChangePhase("stitching");
    let revealTimer = 0;
    let doneTimer = 0;
    const img = new Image();
    img.src = currentPhoto;
    const ready = img.decode ? img.decode().catch(() => undefined) : Promise.resolve();
    const minWait = new Promise((r) => { revealTimer = window.setTimeout(r, 380); });
    void Promise.all([ready, minWait]).then(() => {
      if (changeTokenRef.current !== token) return;
      setIncomingPhoto(currentPhoto);
      setChangePhase("reveal");
      doneTimer = window.setTimeout(() => {
        if (changeTokenRef.current !== token) return;
        setShownPhoto(currentPhoto);
        setIncomingPhoto(null);
        setChangePhase("idle");
      }, 640);
    });
    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(doneTimer);
    };
    // shownPhoto/incomingPhoto intentionally excluded: this runs per target.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    setWornId(already ? fallbackWorn(next) : product.id); resetZoom();
  };

  const handleCategoryChange = (cat: FitCategory) => {
    setActiveCat(cat);
    setShift(0);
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


  const orderedIds = categoryIds.length
    ? categoryIds.map((_, i) => categoryIds[(i + ((shift % categoryIds.length) + categoryIds.length) % categoryIds.length) % categoryIds.length])
    : [];
  const rotateCards = (dir: number) => {
    if (categoryIds.length > 1) setShift((v) => v + dir);
  };
  const onSwipeDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest(".fit-model,.fit-card,.fit-buy,.fit-dock,.fit-topbar,button")) return;
    swipeRef.current = { x: e.clientX, y: e.clientY };
  };
  const onSwipeUp = (e: React.PointerEvent) => {
    if (!swipeRef.current) return;
    const dx = e.clientX - swipeRef.current.x;
    swipeRef.current = null;
    if (Math.abs(dx) > 56) rotateCards(dx < 0 ? 1 : -1);
  };

  return (
    <section className="fit-sec" id="fit" aria-label="Virtual Fitting Room">
      <div className="fit-bg" aria-hidden="true">
        <img key={shownPhoto} src={shownPhoto} alt="" draggable={false} />
        <span />
      </div>

      <div
        className="fit-shell"
        onPointerDown={onSwipeDown}
        onPointerUp={onSwipeUp}
      >
        {/* Top bar: identity + gender | categories | fit summary */}
        <div className="fit-topbar">
          <div className="fit-brand glass">
            <div>
              <p className="fit-kicker">Virtual try-on</p>
              <h2 className="display fit-title">The Fit Room</h2>
            </div>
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

          <nav className="fit-cats glass" role="tablist" aria-label="Try-on categories">
            {FIT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={activeCat === cat}
                className={activeCat === cat ? "on" : undefined}
                onClick={() => handleCategoryChange(cat)}
              >
                {cat}
              </button>
            ))}
          </nav>

          <div className="fit-summary glass" aria-label="Your fit summary">
            <span className="fit-summary-label">
              Your fit · {equippedIds.length} piece{equippedIds.length === 1 ? "" : "s"}
            </span>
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
              <span className="fit-empty">Pick a piece to start</span>
            )}
          </div>
        </div>

        {/* Stage */}
        <div className="fit-stage">
          <span className="fit-word" aria-hidden="true">FIT</span>

          <div
            ref={stageRef}
            className={`fit-model${effectiveZoom > 1 ? " zoomed" : ""}`}
            role="img"
            aria-label={`${gender} model wearing ${wornId ? byId(wornId).name : "base outfit"}. Activate to zoom.`}
            onPointerMove={onStageMove}
            onPointerDown={onStageDown}
            onPointerUp={onStageUp}
            onPointerLeave={() => { if (zoom === 1) { setHoverZoom(false); setPan({ x: 0, y: 0 }); } }}
          >
            <div
              className="fit-zoom-layer"
              style={{ transform: `translate(${pan.x}px,${pan.y}px) scale(${effectiveZoom})` }}
            >
              <img className="fit-photo fit-photo-prev" src={shownPhoto} alt="" aria-hidden="true" draggable={false} />
              {incomingPhoto && (
                <img key={incomingPhoto} className="fit-photo fit-photo-incoming" src={incomingPhoto} alt="" aria-hidden="true" draggable={false} />
              )}
            </div>
            {changePhase !== "idle" && (
              <div className={`fit-change fit-change-${changePhase}`} aria-hidden="true">
                <span className="fit-scan" />
              </div>
            )}
            <span className="sr-only" role="status" aria-live="polite">
              {changePhase === "idle" ? "" : "Changing outfit"}
            </span>
          </div>
          {changePhase !== "idle" && (
            <span className="fit-stitch-label glass" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 20c6-1 12-7 14-14l2-2-1 3C17 13 11 19 4 20Z" /><circle cx="17.5" cy="6.5" r="1.4" /></svg>
              Stitching your fit
              <span className="fit-dots"><i /><i /><i /></span>
            </span>
          )}
          <div className="fit-model-shadow" aria-hidden="true" />
          <div className="fit-stage-tag glass">
            <span>{wornId ? byId(wornId).name : "Base outfit"}</span>
            <small>{gender === "male" ? "Male model" : "Female model"} · hover to zoom</small>
          </div>

          {/* Floating glass product cards, perspective arc */}
          <div className="fit-cards" aria-label={`${activeCat} pieces`}>
            {orderedIds.map((id, idx) => {
              const p = byId(id);
              const on = isEquipped(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  className={`fit-card slot-${Math.min(idx, 4)}${on ? " equipped" : ""}${selectedId === id ? " sel" : ""}`}
                  onClick={() => toggleTryOn(p)}
                  aria-label={`${on ? "Take off" : "Try on"} ${p.name}`}
                >
                  {on && <span className="fit-on-badge">On</span>}
                  <span className="fit-card-img">
                    <img src={p.img} alt="" draggable={false} />
                  </span>
                  <b>{p.name}</b>
                  <span className="fit-card-price">{formatTaka(p.price)}</span>
                </button>
              );
            })}
          </div>

          {categoryIds.length > 1 && (
            <>
              <button type="button" className="fit-arrow left glass" aria-label="Previous pieces" onClick={() => rotateCards(-1)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
              </button>
              <button type="button" className="fit-arrow right glass" aria-label="Next pieces" onClick={() => rotateCards(1)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
              </button>
            </>
          )}

          {/* Left vertical glass dock */}
          <div className="fit-dock glass" aria-label="Fitting room actions">
            <button type="button" onClick={handleShuffle} title="Style a look" aria-label="Style a look">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></svg>
              <small>Look</small>
            </button>
            <button type="button" onClick={handleClear} title="Clear outfit" aria-label="Clear outfit">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
              <small>Clear</small>
            </button>
            <button type="button" onClick={onOpenBag} title="Open bag" aria-label="Open shopping bag">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12.2a1.8 1.8 0 0 1-1.8 1.8H8A1.8 1.8 0 0 1 6.2 20.2L5 8Z" /><path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10" /></svg>
              <small>Bag{bagCount > 0 ? ` ${bagCount}` : ""}</small>
              {bagCount > 0 && <span className="fit-dock-badge">{bagCount}</span>}
            </button>
          </div>

          <div className="fit-zoom-tools glass">
            <button type="button" aria-label="Zoom out" onClick={() => { const z = Math.max(1, zoom - .45); setZoom(z); if (z === 1) setPan({ x: 0, y: 0 }); }}>−</button>
            <button type="button" aria-label="Reset zoom" onClick={resetZoom}>{Math.round(effectiveZoom * 100)}%</button>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom(Math.min(3, zoom === 1 ? 2.3 : zoom + .45))}>+</button>
          </div>
        </div>

        {/* Bottom frosted purchase bar */}
        <div className="fit-buy glass">
          <div className="fit-sel-info">
            <span className="fit-sel-thumb">
              <img ref={dockThumbRef} src={selectedProduct.img} alt={selectedProduct.name} draggable={false} />
            </span>
            <div>
              <b>{selectedProduct.name}</b>
              <small>{formatTaka(selectedProduct.price)} · Demo</small>
            </div>
          </div>

          <div className="fit-buy-mid">
            <span className="fit-buy-label">Size</span>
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
          </div>

          <div className="fit-buy-mid fit-colour">
            <span className="fit-buy-label">Colour · {selectedProduct.colourName}</span>
            <span className="fit-swatch" style={{ background: selectedProduct.colourHex }} aria-hidden="true" />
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
            <button type="button" className="fit-add-btn" ref={addBtnRef} onClick={() => void handleAddSelected()}>
              <span ref={addLabelRef}>Add to Bag</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
