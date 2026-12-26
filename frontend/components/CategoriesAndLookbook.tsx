"use client";

import { useEffect, useRef } from "react";
import { CATS, LOOKBOOK_ITEMS, type CategoryFilter } from "@/lib/catalog";

interface CategoriesSectionProps {
  onSelectCategory: (filter: CategoryFilter) => void;
}

export function CategoriesSection({ onSelectCategory }: CategoriesSectionProps) {
  return (
    <section className="cat-sec" id="categories">
      <div className="wrap">
        <div className="sec-head" data-reveal>
          <div>
            <span className="label">03 — Categories</span>
            <h2 className="display">
              Pick your
              <br />
              <em>colour</em>
            </h2>
          </div>
          <p>
            Four moods, one stitch. Choose a door — each one opens the shop
            already filtered for you.
          </p>
        </div>

        <div className="cat-grid" id="catGrid">
          {CATS.map((c, i) => (
            <button
              key={c.name}
              className="cat-card"
              data-reveal
              style={{ transitionDelay: `${i * 90}ms` }}
              aria-label={`Shop ${c.name}`}
              onClick={() => onSelectCategory(c.filter)}
            >
              <img src={c.img} alt={`${c.name} category`} />
              <span className="cat-scrim" aria-hidden="true" />
              <span className="cat-meta">
                <span>
                  <small>{c.note}</small>
                  <h3 className="display">{c.name}</h3>
                </span>
                <span className="cat-arrow">
                  <svg viewBox="0 0 24 24">
                    <path d="M7 17 17 7M9 7h8v8" />
                  </svg>
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function LookbookSection() {
  const vpRef = useRef<HTMLDivElement | null>(null);
  const progRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const vp = vpRef.current;
    const prog = progRef.current;
    if (!vp || !prog) return;

    let drag = false;
    let startX = 0;
    let startScroll = 0;

    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return; // keep native momentum scroll on touch
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      drag = true;
      startX = e.clientX;
      startScroll = vp.scrollLeft;
      vp.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      vp.scrollLeft = startScroll - (e.clientX - startX);
    };
    const onEnd = () => {
      drag = false;
    };
    const onScroll = () => {
      const max = vp.scrollWidth - vp.clientWidth;
      prog.style.width = `${max ? 12 + 88 * (vp.scrollLeft / max) : 100}%`;
    };

    vp.addEventListener("pointerdown", onDown);
    vp.addEventListener("pointermove", onMove);
    vp.addEventListener("pointerup", onEnd);
    vp.addEventListener("pointercancel", onEnd);
    vp.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      vp.removeEventListener("pointerdown", onDown);
      vp.removeEventListener("pointermove", onMove);
      vp.removeEventListener("pointerup", onEnd);
      vp.removeEventListener("pointercancel", onEnd);
      vp.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <section className="book-sec" id="lookbook">
      <div className="wrap sec-head" data-reveal style={{ marginBottom: "30px" }}>
        <div>
          <span className="label">04 — Lookbook</span>
          <h2 className="display">
            On the <em>street</em>
          </h2>
        </div>
        <p>Drag sideways. This is how the drop lives outside the studio.</p>
      </div>

      <div className="book-viewport" id="bookViewport" ref={vpRef} data-reveal>
        <div className="book-track" id="bookTrack">
          {LOOKBOOK_ITEMS.map((it) => (
            <figure
              key={it.cap}
              className={`book-item${it.tile ? " tile" : ""}`}
            >
              <img
                src={it.img}
                alt={`${it.cap} lookbook`}
                draggable={false}
              />
              <figcaption>{it.cap}</figcaption>
            </figure>
          ))}
        </div>
      </div>

      <div className="wrap">
        <div className="progress">
          <i id="bookProgress" ref={progRef} />
        </div>
      </div>
    </section>
  );
}
