"use client";

import { useEffect, useRef, useState } from "react";
import {
  CATS,
  LOOKBOOK_ITEMS,
  type CategoryFilter,
  type Product,
} from "@/lib/catalog";
import { useProducts } from "@/lib/use-storefront";
import { DEFAULT_CONTENT, type HomepageContent } from "@/lib/content";

interface CategoriesSectionProps {
  onSelectCategory: (filter: CategoryFilter) => void;
  content?: HomepageContent["categories"];
}

/* Refined warm-neutral tones matching the main cream canvas (subtle elevation per door). */
const DOOR_TONES = [
  { bg: "var(--paper)", ink: "var(--navy)", chip: "rgba(23,21,68,.08)" },
  { bg: "var(--cream2)", ink: "var(--navy)", chip: "rgba(23,21,68,.08)" },
  { bg: "#e8dec9", ink: "var(--navy)", chip: "rgba(23,21,68,.09)" },
  { bg: "#e2d6be", ink: "var(--navy)", chip: "rgba(23,21,68,.09)" },
] as const;

function pieceCount(products: Product[], filter: CategoryFilter): number {
  if (filter === "All") return products.length;
  if (filter === "Bottoms")
    return products.filter((p) => p.cat === "Bottoms" || p.cat === "Accessories")
      .length;
  return products.filter((p) => p.cat === filter || p.categoryLabel === filter).length;
}

export function CategoriesSection({
  onSelectCategory,
  content = DEFAULT_CONTENT.categories,
}: CategoriesSectionProps) {
  const [active, setActive] = useState(0);
  const { products } = useProducts();
  const doors = content.items.length ? content.items : CATS;

  return (
    <section className="cat-sec" id="categories">
      <div className="wrap">
        <div className="sec-head" data-reveal>
          <div>
            <span className="label">{content.label}</span>
            <h2 className="display">
              {content.heading === DEFAULT_CONTENT.categories.heading ? (
                <>
                  Pick your
                  <br />
                  <em>colour</em>
                </>
              ) : (
                content.heading
              )}
            </h2>
          </div>
          <p>{content.subtext}</p>
        </div>

        <div
          className="cat-doors"
          data-reveal
          onMouseLeave={() => setActive(0)}
        >
          {doors.map((c, i) => {
            const tone = DOOR_TONES[i % DOOR_TONES.length];
            const isActive = active === i;
            return (
              <button
                key={`${c.name}-${i}`}
                type="button"
                className={`cat-door${isActive ? " is-open" : ""}`}
                style={
                  {
                    "--door-bg": tone.bg,
                    "--door-ink": tone.ink,
                    "--door-chip": tone.chip,
                  } as React.CSSProperties
                }
                aria-label={`Shop ${c.name} — ${pieceCount(products, c.filter as CategoryFilter)} pieces`}
                aria-expanded={isActive}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => {
                  /* First tap on a closed door opens it (touch);
                     tapping the open door goes to the shop. */
                  if (!isActive && window.matchMedia("(hover: none)").matches) {
                    setActive(i);
                    return;
                  }
                  onSelectCategory(c.filter as CategoryFilter);
                }}
              >
                <span className="cat-door-stitch" aria-hidden="true" />
                <span className="cat-door-top">
                  <span className="cat-door-index">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="cat-door-count">
                    {pieceCount(products, c.filter as CategoryFilter)} pieces
                  </span>
                </span>

                <span className="cat-door-img" aria-hidden="true">
                  <img src={c.img} alt="" draggable={false} style={{ objectFit: "contain", objectPosition: "center" }} />
                </span>

                <span className="cat-door-name display" aria-hidden="true">
                  {c.name}
                </span>

                <span className="cat-door-meta">
                  <span>
                    <small>{c.note}</small>
                    <strong className="display">{c.name}</strong>
                  </span>
                  <span className="cat-arrow" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="M7 17 17 7M9 7h8v8" />
                    </svg>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function LookbookSection({
  content = DEFAULT_CONTENT.lookbook,
}: {
  content?: HomepageContent["lookbook"];
} = {}) {
  const frames = content.items.length ? content.items : LOOKBOOK_ITEMS;
  const vpRef = useRef<HTMLDivElement | null>(null);
  const progRef = useRef<HTMLElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const vp = vpRef.current;
    const prog = progRef.current;
    const ghost = ghostRef.current;
    if (!vp || !prog) return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let drag = false;
    let startX = 0;
    let startScroll = 0;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0; // px per ms, for momentum
    let momentumRaf = 0;
    let driftRaf = 0;
    let hovering = false;
    let inView = false;
    let driftDir = 1;

    const stopMomentum = () => cancelAnimationFrame(momentumRaf);
    const stopDrift = () => cancelAnimationFrame(driftRaf);

    const startDrift = () => {
      if (reduced) return;
      stopDrift();
      const step = () => {
        if (!drag && !hovering && inView) {
          const max = vp.scrollWidth - vp.clientWidth;
          if (vp.scrollLeft >= max - 1) driftDir = -1;
          if (vp.scrollLeft <= 0) driftDir = 1;
          vp.scrollLeft += driftDir * 0.45;
        }
        driftRaf = requestAnimationFrame(step);
      };
      driftRaf = requestAnimationFrame(step);
    };

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? false;
        if (inView) startDrift();
        else stopDrift();
      },
      { threshold: 0.25 }
    );
    io.observe(vp);

    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return; // native momentum on touch
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      stopMomentum();
      drag = true;
      setDragging(true);
      startX = lastX = e.clientX;
      lastT = performance.now();
      velocity = 0;
      startScroll = vp.scrollLeft;
      vp.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const now = performance.now();
      const dt = Math.max(now - lastT, 1);
      velocity = (e.clientX - lastX) / dt;
      lastX = e.clientX;
      lastT = now;
      vp.scrollLeft = startScroll - (e.clientX - startX);
    };
    const onEnd = () => {
      if (!drag) return;
      drag = false;
      setDragging(false);
      if (reduced) return;
      /* Momentum: keep gliding with friction after release. */
      let v = -velocity * 16; // px per frame
      const glide = () => {
        v *= 0.94;
        if (Math.abs(v) < 0.25) return;
        vp.scrollLeft += v;
        momentumRaf = requestAnimationFrame(glide);
      };
      momentumRaf = requestAnimationFrame(glide);
    };
    const onScroll = () => {
      const max = vp.scrollWidth - vp.clientWidth;
      const p = max ? vp.scrollLeft / max : 0;
      prog.style.width = `${12 + 88 * p}%`;
      if (ghost)
        ghost.style.transform = `translateX(${(-p * 18).toFixed(2)}%)`;
    };
    const onEnter = () => {
      hovering = true;
    };
    const onLeave = () => {
      hovering = false;
    };

    vp.addEventListener("pointerdown", onDown);
    vp.addEventListener("pointermove", onMove);
    vp.addEventListener("pointerup", onEnd);
    vp.addEventListener("pointercancel", onEnd);
    vp.addEventListener("scroll", onScroll, { passive: true });
    vp.addEventListener("pointerenter", onEnter);
    vp.addEventListener("pointerleave", onLeave);
    onScroll();

    return () => {
      io.disconnect();
      stopMomentum();
      stopDrift();
      vp.removeEventListener("pointerdown", onDown);
      vp.removeEventListener("pointermove", onMove);
      vp.removeEventListener("pointerup", onEnd);
      vp.removeEventListener("pointercancel", onEnd);
      vp.removeEventListener("scroll", onScroll);
      vp.removeEventListener("pointerenter", onEnter);
      vp.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <section className="book-sec" id="lookbook">
      <div className="book-ghost display" ref={ghostRef} aria-hidden="true">
        {content.ghost}
      </div>

      <div className="wrap sec-head" data-reveal style={{ marginBottom: "30px" }}>
        <div>
          <span className="label">{content.label}</span>
          <h2 className="display">
            {content.heading === DEFAULT_CONTENT.lookbook.heading ? (
              <>
                On the <em>street</em>
              </>
            ) : (
              content.heading
            )}
          </h2>
        </div>
        <p>{content.subtext}</p>
      </div>

      <div
        className={`book-viewport${dragging ? " is-dragging" : ""}`}
        id="bookViewport"
        ref={vpRef}
        data-reveal
      >
        <div className="book-track" id="bookTrack">
          {frames.map((it, i) => (
            <figure
              key={`${it.cap}-${i}`}
              className={`book-item${it.tile ? " tile" : ""} book-v${i % 4}`}
            >
              <span className="book-imgwrap">
                <img src={it.img} alt={`${it.cap} lookbook`} draggable={false} />
              </span>
              <figcaption>
                <span className="book-cap-index">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {it.cap}
                {"caption" in it && it.caption && it.caption !== it.cap
                  ? ` — ${it.caption}`
                  : ""}
              </figcaption>
            </figure>
          ))}

          <div className="book-end" aria-hidden="true">
            <span className="display">
              {content.endText === DEFAULT_CONTENT.lookbook.endText ? (
                <>
                  Your
                  <br />
                  street
                  <br />
                  next
                </>
              ) : (
                content.endText
              )}
            </span>
            <small>Tag @fabriklo to be featured</small>
          </div>
        </div>
      </div>

      <div className="wrap book-foot">
        <span className="book-hint" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" />
          </svg>
          Drag
        </span>
        <div className="progress">
          <i id="bookProgress" ref={progRef} />
        </div>
        <span className="book-count">
          {String(frames.length).padStart(2, "0")} frames
        </span>
      </div>
    </section>
  );
}
