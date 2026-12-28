"use client";

import { SIZES, type ProductVariant, type Size } from "@/lib/catalog";

/** Colour + size picker driven by backend variants.
 *  No variants (backend off / legacy product) = plain size row, all enabled. */
export default function VariantPicker({
  variants, colour, size, onColour, onSize, compact = false, fallbackColour, fallbackHex,
}: {
  variants: ProductVariant[];
  colour: string;
  size: Size;
  onColour: (colour: string) => void;
  onSize: (size: Size) => void;
  compact?: boolean;
  fallbackColour?: string;
  fallbackHex?: string;
}) {
  const colours = [...new Map(variants.map((v) => [v.colour, v.colourHex ?? undefined])).entries()];
  const forColour = variants.filter((v) => v.colour === colour);
  const stockFor = (s: Size) => forColour.find((v) => v.size === s)?.stock;
  const selectedStock = variants.length ? stockFor(size) : undefined;

  return (
    <div className={`vp${compact ? " vp-compact" : ""}`}>
      {colours.length > 1 ? (
        <div className="vp-row" role="group" aria-label="Colour">
          <span className="vp-label">{colour}</span>
          {colours.map(([name, hex]) => {
            const anyStock = variants.some((v) => v.colour === name && v.stock > 0);
            return (
              <button key={name} type="button" title={anyStock ? name : `${name} — sold out`}
                aria-label={`Colour ${name}${anyStock ? "" : " (sold out)"}`} aria-pressed={colour === name}
                className={`vp-swatch${colour === name ? " on" : ""}${anyStock ? "" : " out"}`}
                style={{ background: hex ?? "#171544" }} onClick={() => onColour(name)} />
            );
          })}
        </div>
      ) : fallbackColour && !compact ? (
        <div className="vp-row">
          <span className="vp-swatch on" style={{ background: fallbackHex ?? "#171544" }} aria-hidden="true" />
          <span className="vp-label">{colour || fallbackColour}</span>
        </div>
      ) : null}
      <div className="vp-row" role="group" aria-label="Size">
        {SIZES.map((s) => {
          const stock = variants.length ? stockFor(s) : undefined;
          const soldOut = variants.length > 0 && (stock === undefined || stock === 0);
          return (
            <button key={s} type="button" disabled={soldOut} aria-pressed={size === s}
              aria-label={soldOut ? `Size ${s} — sold out` : `Size ${s}${stock !== undefined && stock <= 5 ? ` — only ${stock} left` : ""}`}
              className={`vp-size${size === s ? " on" : ""}${soldOut ? " out" : ""}`}
              onClick={() => onSize(s)}>
              {s}{soldOut ? <small>sold out</small> : stock !== undefined && stock <= 5 ? <small>{stock} left</small> : null}
            </button>
          );
        })}
      </div>
      {!compact && selectedStock !== undefined && (
        selectedStock === 0
          ? <p className="vp-stock out" role="status">Sold out in {colour} · {size} — pick another size or colour.</p>
          : selectedStock <= 5
            ? <p className="vp-stock low" role="status">Only {selectedStock} left in {colour} · {size}.</p>
            : <p className="vp-stock ok" role="status">In stock — {colour} · {size}.</p>
      )}
    </div>
  );
}

/** Pick a sensible default colour/size from variants (first in-stock). */
export function defaultVariantSelection(variants: ProductVariant[], fallbackColour: string): { colour: string; size: Size } {
  if (!variants.length) return { colour: fallbackColour, size: "M" };
  const inStock = variants.filter((v) => v.stock > 0);
  const pool = inStock.length ? inStock : variants;
  const preferred = pool.find((v) => v.colour === fallbackColour && v.size === "M")
    ?? pool.find((v) => v.size === "M") ?? pool[0];
  return { colour: preferred.colour, size: preferred.size };
}

export function findVariant(variants: ProductVariant[], colour: string, size: Size): ProductVariant | undefined {
  return variants.find((v) => v.colour === colour && v.size === size);
}
