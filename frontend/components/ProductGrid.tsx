"use client";

import { useRef } from "react";
import {
  FILTERS,
  PRODUCTS,
  formatTaka,
  type CategoryFilter,
  type Size,
} from "@/lib/catalog";

interface ProductGridProps {
  activeFilter: CategoryFilter;
  onFilterChange: (filter: CategoryFilter) => void;
  onQuickAddWithBagDrop: (opts: {
    id: string;
    size: Size;
    sourceEl: Element | null;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
  }) => Promise<boolean>;
}

export default function ProductGrid({
  activeFilter,
  onFilterChange,
  onQuickAddWithBagDrop,
}: ProductGridProps) {
  const imgRefs = useRef<Record<string, HTMLImageElement | null>>({});

  const handleQuickAdd = async (
    id: string,
    button: HTMLButtonElement
  ) => {
    const labelEl = button.querySelector("span");
    const ok = await onQuickAddWithBagDrop({
      id,
      size: "M",
      sourceEl: imgRefs.current[id] ?? null,
      button,
      labelEl,
    });
    if (ok) {
      window.setTimeout(() => {
        button.classList.remove("is-done");
        if (labelEl) labelEl.textContent = "Quick Add +";
      }, 1400);
    }
  };

  return (
    <section className="grid-sec" id="shop">
      <div className="wrap">
        <div className="sec-head" data-reveal>
          <div>
            <span className="label">05 — The Drop</span>
            <h2 className="display">
              Shop
              <br />
              the <em>stitch</em>
            </h2>
          </div>
          <div className="filters" id="filters">
            {FILTERS.map((f) => (
              <button
                key={f}
                className={`filter${activeFilter === f ? " on" : ""}`}
                onClick={() => onFilterChange(f)}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="product-grid" id="productGrid">
          {PRODUCTS.map((p) => {
            const show = activeFilter === "All" || p.cat === activeFilter;
            return (
              <article
                key={`${p.id}-${activeFilter}`}
                className={`product${show ? " show-anim" : " hide"}`}
                id={`prod-${p.id}`}
              >
                <div className="stage">
                  <img
                    src={p.img}
                    alt={p.name}
                    loading="lazy"
                    ref={(el) => {
                      imgRefs.current[p.id] = el;
                    }}
                  />
                  <button
                    className="quick-add"
                    onClick={(e) => void handleQuickAdd(p.id, e.currentTarget)}
                  >
                    <span>Quick Add +</span>
                  </button>
                </div>
                <h3>{p.name}</h3>
                <div className="cat">{p.cat}</div>
                <div className="price">
                  {formatTaka(p.price)}{" "}
                  <span
                    style={{
                      color: "var(--muted)",
                      fontWeight: 600,
                      fontSize: "12px",
                    }}
                  >
                    demo
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
