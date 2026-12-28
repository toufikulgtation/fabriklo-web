"use client";

import { useEffect, useRef, useState } from "react";
import { readWishlist, toggleWishlist } from "@/lib/store";
import Link from "next/link";
import {
  FILTERS,
  formatTaka,
  variantPrice,
  type CategoryFilter,
  type ProductVariant,
  type Size,
} from "@/lib/catalog";
import { fetchStockDetail } from "@/lib/stock";
import { useProducts } from "@/lib/use-storefront";
import VariantPicker, { defaultVariantSelection, findVariant } from "./VariantPicker";
import { setPendingVariant } from "@/lib/store";
import Image from "next/image";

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
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const [colours, setColours] = useState<Record<string, string>>({});
  const [variantsMap, setVariantsMap] = useState<Record<string, ProductVariant[]>>({});
  const { products } = useProducts();
  useEffect(() => { setWishlist(readWishlist()); }, []);
  useEffect(() => {
    if (!products.length) return;
    fetchStockDetail(products.map((p) => p.id)).then((d) => {
      if (d) setVariantsMap(d.variants);
    }).catch(() => {});
  }, [products]);

  const handleQuickAdd = async (
    id: string,
    button: HTMLButtonElement
  ) => {
    const labelEl = button.querySelector("span");
    const ok = await onQuickAddWithBagDrop({
      id,
      size: sizes[id] ?? "M",
      sourceEl: imgRefs.current[id] ?? null,
      button,
      labelEl,
    });
    if (ok) {
      window.setTimeout(() => {
        button.classList.remove("is-done");
        if (labelEl) labelEl.textContent = "Add to Bag";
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
          {products.map((p) => {
            const show = activeFilter === "All" || p.cat === activeFilter || p.categoryLabel === activeFilter;
            const pVariants = variantsMap[p.id] ?? [];
            const pColour = colours[p.id] ?? defaultVariantSelection(pVariants, p.colourName).colour;
            const pSize = sizes[p.id] ?? defaultVariantSelection(pVariants, p.colourName).size;
            const pVariant = findVariant(pVariants, pColour, pSize);
            const pPrice = variantPrice(pVariant, p.price);
            const pSoldOut = pVariants.length > 0 && (!pVariant || pVariant.stock === 0);
            return (
              <article
                key={`${p.id}-${activeFilter}`}
                className={`product${show ? " show-anim" : " hide"}`}
                id={`prod-${p.id}`}
              >
                <div className="stage">
                  <Link href={`/products/${p.id}`} aria-label={p.name} className="stage-imglink">
                    <Image
                      src={p.img}
                      alt={p.name}
                      width={640} height={640}
                      sizes="(max-width:640px) 50vw, (max-width:1100px) 33vw, 320px"
                      loading="lazy"
                      style={{ objectFit: "contain", objectPosition: "center" }}
                      ref={(el) => {
                        imgRefs.current[p.id] = el;
                      }}
                    />
                  </Link>
                  <button
                    type="button"
                    className={`card-heart${wishlist.includes(p.id) ? " on" : ""}`}
                    aria-label={wishlist.includes(p.id) ? `Remove ${p.name} from wishlist` : `Add ${p.name} to wishlist`}
                    aria-pressed={wishlist.includes(p.id)}
                    onClick={() => setWishlist(toggleWishlist(p.id))}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5S4 15.5 4 9.8A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.8c0 5.7-8 10.7-8 10.7Z" /></svg>
                  </button>
                  <span className="card-colour-dot" style={{ background: pVariant?.colourHex ?? p.colourHex }} title={pColour} aria-hidden="true" />
                  <div className="card-actions">
                    <button type="button" className="btn-add-bag" disabled={pSoldOut} onClick={(e) => void handleQuickAdd(p.id, e.currentTarget)}>
                      <span>{pSoldOut ? "Sold Out" : "Add to Bag"}</span>
                    </button>
                    <button type="button" className="btn-buy-now" onClick={async (e) => { const ok = await onQuickAddWithBagDrop({ id: p.id, size: pSize, sourceEl: imgRefs.current[p.id] ?? null, button: e.currentTarget, labelEl: e.currentTarget.querySelector("span") }); if (ok) window.location.href = "/cart"; }}>
                      <span>Buy Now</span>
                    </button>
                  </div>
                </div>
                <h3>
                  <Link href={`/products/${p.id}`}>{p.name}</Link>
                </h3>
                <div className="cat">{p.cat}</div>
                <div className="price">
                  {formatTaka(pPrice)}
                </div>
                <VariantPicker compact variants={pVariants} colour={pColour} size={pSize}
                  onColour={(c) => { setColours((prev) => ({ ...prev, [p.id]: c }));
                    const v = findVariant(pVariants, c, pSize); if (v) setPendingVariant(p.id, v.id); }}
                  onSize={(sz) => { setSizes((prev) => ({ ...prev, [p.id]: sz }));
                    const v = findVariant(pVariants, pColour, sz); if (v) setPendingVariant(p.id, v.id); }} />
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
