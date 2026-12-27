"use client";

import type { Product } from "@/lib/catalog";
import { formatTaka } from "@/lib/catalog";

interface ProductItemProps {
  product: Product;
  variant: "rail" | "shelf";
  onSelect: (product: Product, triggerEl: HTMLButtonElement) => void;
}

/**
 * Interactive product card inside the StoreRoom (hanging on the rail or
 * resting on a display shelf). Lifts with a soft spotlight on hover/focus
 * and opens QuickView on click/Enter/Space.
 */
export default function ProductItem({
  product,
  variant,
  onSelect,
}: ProductItemProps) {
  return (
    <button
      type="button"
      className={`uz-product uz-product-${variant}`}
      onClick={(e) => onSelect(product, e.currentTarget)}
      aria-label={`Inspect ${product.name}, ${formatTaka(product.price)}`}
    >
      {variant === "rail" && (
        <span className="uz-product-hook" aria-hidden="true">
          <svg viewBox="0 0 36 32" width="36" height="32">
            <path
              d="M18 30 L18 14 C18 7 13 3 8 5 C4 7 4 13 9 15"
              fill="none"
              stroke="#171544"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </span>
      )}

      <span className="uz-product-glow" aria-hidden="true" />

      <span className="uz-product-media">
        <img
          src={product.img}
          alt={product.name}
          loading="lazy"
          draggable={false}
        />
      </span>

      <span className="uz-product-meta">
        <strong className="uz-product-name">{product.name}</strong>
        <span className="uz-product-price">{formatTaka(product.price)}</span>
      </span>
    </button>
  );
}
