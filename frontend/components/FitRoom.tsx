"use client";

import { useMemo, useRef, useState } from "react";
import { SIZES, byId, formatTaka, type Product, type Size } from "@/lib/catalog";
import { isBagFlightBusy } from "@/lib/bag-choreography";

export type FitCategory = "Tops" | "Outerwear" | "Bottoms" | "Shoes" | "Accessories";
export type FitGender = "male" | "female";

interface SlotPlacement {
  left: string;
  top: string;
  width: string;
  rotate?: string;
}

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

const EMPTY_EQUIPPED: EquippedState = {
  top: null,
  outerwear: null,
  bottom: null,
  shoes: null,
  cap: null,
  tote: null,
};

/**
 * Calibrated % placement inside the matched 16:9 studio model photos
 * (fit-model-male.jpg & fit-model-female.jpg share identical framing & wall).
 */
const PLACEMENTS: Record<FitGender, Record<string, SlotPlacement>> = {
  male: {
    tee: { left: "50%", top: "24.6%", width: "16.8%" },
    sweatshirt: { left: "50%", top: "24.8%", width: "17.8%" },
    polo: { left: "50%", top: "24.0%", width: "16.6%" },
    knit: { left: "50%", top: "24.8%", width: "18.2%" },
    stripe: { left: "50%", top: "24.6%", width: "18.6%" },
    hoodie: { left: "50%", top: "20.2%", width: "18.8%" },
    overshirt: { left: "50%", top: "23.8%", width: "18.2%" },
    denim: { left: "50%", top: "24.0%", width: "18.2%" },
    cargo: { left: "50%", top: "53.8%", width: "12.6%" },
    cap: { left: "50.3%", top: "8.3%", width: "7.8%", rotate: "-3deg" },
    tote: { left: "57.2%", top: "54.0%", width: "9.2%", rotate: "2deg" },
  },
  female: {
    tee: { left: "50%", top: "24.8%", width: "15.4%" },
    sweatshirt: { left: "50%", top: "25.0%", width: "16.4%" },
    polo: { left: "50%", top: "24.2%", width: "15.2%" },
    knit: { left: "50%", top: "25.0%", width: "16.8%" },
    stripe: { left: "50%", top: "24.8%", width: "17.2%" },
    hoodie: { left: "50%", top: "20.5%", width: "17.4%" },
    overshirt: { left: "50%", top: "24.1%", width: "16.8%" },
    denim: { left: "50%", top: "24.3%", width: "16.8%" },
    cargo: { left: "50%", top: "53.0%", width: "12.2%" },
    cap: { left: "50.3%", top: "8.6%", width: "7.5%", rotate: "-3deg" },
    tote: { left: "56.6%", top: "53.5%", width: "8.8%", rotate: "2deg" },
  },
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
  const [size, setSize] = useState<Size>("M");
  const [carouselShift, setCarouselShift] = useState(0);
  const [outfitIdx, setOutfitIdx] = useState(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const addBtnRef = useRef<HTMLButtonElement | null>(null);
  const addLabelRef = useRef<HTMLSpanElement | null>(null);
  const dockThumbRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<number | null>(null);

  const categoryIds = CATEGORY_PRODUCTS[activeCat];
  const selectedProduct: Product = byId(selectedId);

  // Split category products evenly onto left & right floating glass arcs
  const { leftCards, rightCards } = useMemo(() => {
    const list = [...categoryIds];
    if (list.length > 1 && carouselShift !== 0) {
      const s = ((carouselShift % list.length) + list.length) % list.length;
      list.push(...list.splice(0, s));
    }
    const left: Product[] = [];
    const right: Product[] = [];
    list.forEach((id, idx) => {
      const p = byId(id);
      if (idx % 2 === 0) left.push(p);
      else right.push(p);
    });
    // Guarantee visual balance on both sides by showing subtle repeat peek cards when category has < 4 items
    const allOthers = ["hoodie", "sweatshirt", "overshirt", "denim", "stripe", "polo"].filter(
      (id) => !categoryIds.includes(id)
    );
    let pad = 0;
    while (left.length < 3 && pad < allOthers.length) {
      left.push(byId(allOthers[pad++]));
    }
    while (right.length < 3 && pad < allOthers.length) {
      right.push(byId(allOthers[pad++]));
    }
    return { leftCards: left.slice(0, 3), rightCards: right.slice(0, 3) };
  }, [categoryIds, carouselShift]);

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
    setEquipped((prev) => {
      const already = prev[slot] === product.id;
      const next = { ...prev, [slot]: already ? null : product.id };
      // Putting on a top naturally hides conflicting outerwear only if user clicks a top explicitly
      if (slot === "top" && !already && prev.outerwear === "hoodie") {
        next.outerwear = null;
      }
      return next;
    });
  };

  const handleCategoryChange = (cat: FitCategory) => {
    setActiveCat(cat);
    setCarouselShift(0);
    const first = CATEGORY_PRODUCTS[cat][0];
    if (first) setSelectedId(first);
  };

  const handleShuffle = () => {
    const nextIdx = (outfitIdx + 1) % CURATED_OUTFITS.length;
    setOutfitIdx(nextIdx);
    const outfit = CURATED_OUTFITS[nextIdx];
    setEquipped({ ...outfit });
    const focus = outfit.outerwear ?? outfit.top ?? outfit.bottom ?? "tee";
    setSelectedId(focus);
    onToast("Full outfit styled — tap any piece to tweak it", `Look 0${nextIdx + 1}`);
  };

  const handleClear = () => {
    setEquipped({ ...EMPTY_EQUIPPED });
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

  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("button,.fit-dock,.fit-bottom-bar,.fit-top-bar,.fit-gender")) {
      return;
    }
    dragStartRef.current = e.clientX;
  };
  const onStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null) return;
    const dx = e.clientX - dragStartRef.current;
    dragStartRef.current = null;
    if (Math.abs(dx) > 48) {
      setCarouselShift((s) => s + (dx < 0 ? 1 : -1));
    }
  };

  const placements = PLACEMENTS[gender];
  const equippedTotal = equippedIds.reduce((sum, id) => sum + byId(id).price, 0);

  return (
    <section className="fit-sec" id="fit" aria-label="Virtual Fitting Room">
      <div
        className="fit-stage"
        ref={stageRef}
        onPointerDown={onStagePointerDown}
        onPointerUp={onStagePointerUp}
        onPointerCancel={() => {
          dragStartRef.current = null;
        }}
      >
        {/* Full-bleed matched 16:9 studio canvas with live try-on layers */}
        <div className="fit-canvas">
          {/* Locked 16:9 frame guarantees pixel-accurate overlay alignment on ALL screen ratios */}
          <div className="fit-frame">
            <img
              className={`fit-model-img${gender === "male" ? " on" : ""}`}
              src="/images/fit-model-male.jpg"
              alt="Male fitting room model"
              draggable={false}
            />
            <img
              className={`fit-model-img${gender === "female" ? " on" : ""}`}
              src="/images/fit-model-female.jpg"
              alt="Female fitting room model"
              draggable={false}
            />

            {/* Subtle oversized FIT editorial watermark behind model */}
            <div className="fit-watermark display" aria-hidden="true">
              FIT
            </div>

            {/* Live Try-On Garment Overlays locked to exact body landmarks */}
            {equipped.bottom && placements[equipped.bottom] && (
              <img
                key={`${gender}-bottom-${equipped.bottom}`}
                className="fit-overlay fit-overlay-bottom"
                src={byId(equipped.bottom).img}
                alt=""
                draggable={false}
                style={{
                  left: placements[equipped.bottom].left,
                  top: placements[equipped.bottom].top,
                  width: placements[equipped.bottom].width,
                }}
              />
            )}

            {equipped.top && placements[equipped.top] && (
              <img
                key={`${gender}-top-${equipped.top}`}
                className="fit-overlay fit-overlay-top"
                src={byId(equipped.top).img}
                alt=""
                draggable={false}
                style={{
                  left: placements[equipped.top].left,
                  top: placements[equipped.top].top,
                  width: placements[equipped.top].width,
                }}
              />
            )}

            {equipped.outerwear && placements[equipped.outerwear] && (
              <img
                key={`${gender}-outer-${equipped.outerwear}`}
                className="fit-overlay fit-overlay-outer"
                src={byId(equipped.outerwear).img}
                alt=""
                draggable={false}
                style={{
                  left: placements[equipped.outerwear].left,
                  top: placements[equipped.outerwear].top,
                  width: placements[equipped.outerwear].width,
                }}
              />
            )}

            {equipped.cap && placements[equipped.cap] && (
              <img
                key={`${gender}-cap-${equipped.cap}`}
                className="fit-overlay fit-overlay-cap"
                src={byId(equipped.cap).img}
                alt=""
                draggable={false}
                style={
                  {
                    left: placements[equipped.cap].left,
                    top: placements[equipped.cap].top,
                    width: placements[equipped.cap].width,
                    ["--ov-rot" as string]:
                      placements[equipped.cap].rotate ?? "0deg",
                  } as React.CSSProperties
                }
              />
            )}

            {equipped.tote && placements[equipped.tote] && (
              <img
                key={`${gender}-tote-${equipped.tote}`}
                className="fit-overlay fit-overlay-tote"
                src={byId(equipped.tote).img}
                alt=""
                draggable={false}
                style={
                  {
                    left: placements[equipped.tote].left,
                    top: placements[equipped.tote].top,
                    width: placements[equipped.tote].width,
                    ["--ov-rot" as string]:
                      placements[equipped.tote].rotate ?? "0deg",
                  } as React.CSSProperties
                }
              />
            )}

            {/* Editorial Sneaker Callout beside feet (clean, intentional — never awkward sticker) */}
            {equipped.shoes && (
              <div className="fit-shoe-callout">
                <img
                  src={byId(equipped.shoes).img}
                  alt={byId(equipped.shoes).name}
                  draggable={false}
                />
                <div>
                  <small>ON FEET</small>
                  <b>{byId(equipped.shoes).name}</b>
                </div>
                <span className="fit-shoe-dot" aria-hidden="true" />
              </div>
            )}
          </div>
        </div>

        {/* Top Floating Frosted Category Pill Bar */}
        <div className="fit-top-bar" role="tablist" aria-label="Try-on categories">
          {FIT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              role="tab"
              aria-selected={activeCat === cat}
              className={`fit-cat-pill${activeCat === cat ? " on" : ""}`}
              onClick={() => handleCategoryChange(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Male / Female Toggle Switch */}
        <div className="fit-gender" role="group" aria-label="Choose model">
          <button
            className={gender === "male" ? "on" : undefined}
            onClick={() => setGender("male")}
          >
            Male
          </button>
          <button
            className={gender === "female" ? "on" : undefined}
            onClick={() => setGender("female")}
          >
            Female
          </button>
        </div>

        {/* Left Floating Vertical Glass Action Dock */}
        <div className="fit-dock" aria-label="Fitting room controls">
          <button
            className="fit-dock-btn on"
            title="Try-on mode"
            aria-label="Try-on mode"
            onClick={() => handleCategoryChange("Tops")}
          >
            <svg viewBox="0 0 24 24">
              <path d="M9 4 5 6 3 11l3 1 1-2v10h10V10l1 2 3-1-2-5-4-2a3 3 0 0 1-6 0Z" />
            </svg>
          </button>
          <button
            className="fit-dock-btn"
            title="Open shopping bag"
            aria-label="Open shopping bag"
            onClick={onOpenBag}
          >
            <svg viewBox="0 0 24 24">
              <path d="M5 8h14l-1.2 12.2a1.8 1.8 0 0 1-1.8 1.8H8A1.8 1.8 0 0 1 6.2 20.2L5 8Z" />
              <path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10" />
            </svg>
            {bagCount > 0 && <span className="fit-dock-badge">{bagCount}</span>}
          </button>
          <button
            className="fit-dock-btn"
            title="Style random full outfit"
            aria-label="Style full outfit"
            onClick={handleShuffle}
          >
            <svg viewBox="0 0 24 24">
              <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
            </svg>
          </button>
          <button
            className="fit-dock-btn"
            title="Reset outfit"
            aria-label="Reset outfit"
            onClick={handleClear}
          >
            <svg viewBox="0 0 24 24">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
        </div>

        {/* Left & Right 3D Perspective Frosted-Glass Garment Arcs */}
        <div className="fit-wing fit-wing-left" aria-label="Garment choices left">
          {leftCards.map((p, idx) => {
            const on = isEquipped(p.id);
            const depth = idx; // 0 = closest/largest, 2 = furthest/smallest
            return (
              <button
                key={`L-${p.id}-${idx}`}
                className={`fit-glass-card d${depth}${on ? " equipped" : ""}${
                  selectedId === p.id ? " sel" : ""
                }`}
                onClick={() => toggleTryOn(p)}
                aria-label={`Try on ${p.name}`}
              >
                {on && <span className="fit-wearing-dot">ON</span>}
                <img src={p.img} alt={p.name} draggable={false} />
                <b>{p.name}</b>
                <span>{formatTaka(p.price)}</span>
              </button>
            );
          })}
        </div>

        <div className="fit-wing fit-wing-right" aria-label="Garment choices right">
          {rightCards.map((p, idx) => {
            const on = isEquipped(p.id);
            const depth = idx;
            return (
              <button
                key={`R-${p.id}-${idx}`}
                className={`fit-glass-card d${depth}${on ? " equipped" : ""}${
                  selectedId === p.id ? " sel" : ""
                }`}
                onClick={() => toggleTryOn(p)}
                aria-label={`Try on ${p.name}`}
              >
                {on && <span className="fit-wearing-dot">ON</span>}
                <img src={p.img} alt={p.name} draggable={false} />
                <b>{p.name}</b>
                <span>{formatTaka(p.price)}</span>
              </button>
            );
          })}
        </div>

        {/* Prev / Next Carousel Arrows + Drag Hint */}
        <button
          className="fit-nav-arrow left"
          aria-label="Previous garments"
          onClick={() => setCarouselShift((s) => s - 1)}
        >
          <svg viewBox="0 0 24 24">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <button
          className="fit-nav-arrow right"
          aria-label="Next garments"
          onClick={() => setCarouselShift((s) => s + 1)}
        >
          <svg viewBox="0 0 24 24">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
        <div className="fit-drag-pill" aria-hidden="true">
          DRAG
        </div>

        {/* Mobile Horizontal Glass Strip (replaces wing arcs on small screens) */}
        <div className="fit-mobile-strip" aria-label="Try-on garments">
          {categoryIds.map((id) => {
            const p = byId(id);
            const on = isEquipped(id);
            return (
              <button
                key={id}
                className={`fit-m-card${on ? " equipped" : ""}`}
                onClick={() => toggleTryOn(p)}
              >
                <img src={p.img} alt={p.name} draggable={false} />
                <b>{p.short}</b>
                <span>{formatTaka(p.price)}</span>
              </button>
            );
          })}
        </div>

        {/* Bottom Floating Frosted-Glass Control Dock */}
        <div className="fit-bottom-bar">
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
              <small>{formatTaka(selectedProduct.price)} · Demo</small>
            </div>
          </div>

          <div className="fit-sel-sizes" role="group" aria-label="Choose size">
            {SIZES.map((s) => (
              <button
                key={s}
                className={size === s ? "sel" : undefined}
                onClick={() => setSize(s)}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="fit-sel-colour">
            <span
              className="swatch"
              style={{ background: selectedProduct.colourHex }}
            />
            <small>{selectedProduct.colourName}</small>
          </div>

          <div className="fit-sel-actions">
            {equippedIds.length > 1 && (
              <button
                className="fit-full-btn"
                onClick={() => void handleAddFullFit()}
                title={`Add all ${equippedIds.length} equipped pieces`}
              >
                Full Fit · {formatTaka(equippedTotal)}
              </button>
            )}
            <button
              className="fit-add-btn"
              ref={addBtnRef}
              onClick={() => void handleAddSelected()}
            >
              <span ref={addLabelRef}>Add to Bag</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
