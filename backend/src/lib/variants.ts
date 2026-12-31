import type { Product, ProductVariant, Size } from "@prisma/client";

export const ALL_SIZES = ["S", "M", "L", "XL"] as const;

/** "S,M,L,XL" (Product.sizes) -> ["S","M","L","XL"], invalid entries dropped. */
export function parseSizes(sizes: string | null | undefined): Size[] {
  const list = (sizes ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s): s is Size => (ALL_SIZES as readonly string[]).includes(s));
  return list.length ? [...new Set(list)] : [...ALL_SIZES];
}

/** Deterministic SKU, e.g. FAB-HOODIE-MIDNIGHT-NAVY-M. Colour part omitted when single-colour. */
export function variantSku(productId: string, colour: string, size: string, multiColour = false): string {
  const clean = (v: string) =>
    v.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  const parts = ["FAB", clean(productId)];
  if (multiColour) parts.push(clean(colour));
  parts.push(clean(size));
  return parts.filter(Boolean).join("-");
}

/** Split a product-level stock across sizes, remainder to the middle sizes. */
export function splitStock(total: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(Math.max(0, total) / count);
  const rest = Math.max(0, total) - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0));
}

export type VariantView = ProductVariant & {
  /** Effective price: variant price, else product price. */
  effectivePrice: number;
  effectiveComparePrice: number | null;
};

export function variantView(v: ProductVariant, product: Pick<Product, "price" | "comparePrice">): VariantView {
  return {
    ...v,
    stock: Math.max(0, v.stock),
    effectivePrice: v.price ?? product.price,
    effectiveComparePrice: v.comparePrice ?? product.comparePrice,
  };
}

/**
 * Public product shape: additive only. When active variants exist,
 * `stock` becomes the variant sum (so existing frontend stock checks stay
 * correct) and `productStock` keeps the legacy product-level number.
 */
export function productWithVariants<T extends Product & { variants?: ProductVariant[] }>(
  product: T,
): Omit<T, "variants"> & {
  variants: VariantView[];
  hasVariants: boolean;
  productStock: number;
  variantStock: number;
  stock: number;
  colours: string[];
  availableSizes: Size[];
} {
  const variants = (product.variants ?? [])
    .filter((v) => v.active)
    .sort((a, b) =>
      a.colour.localeCompare(b.colour) ||
      ALL_SIZES.indexOf(a.size) - ALL_SIZES.indexOf(b.size))
    .map((v) => variantView(v, product));
  const variantStock = variants.reduce((sum, v) => sum + v.stock, 0);
  const hasVariants = variants.length > 0;
  return {
    ...product,
    variants,
    hasVariants,
    productStock: Math.max(0, product.stock),
    variantStock,
    stock: hasVariants ? variantStock : Math.max(0, product.stock),
    colours: [...new Set(variants.map((v) => v.colour))],
    availableSizes: hasVariants
      ? [...new Set(variants.filter((v) => v.stock > 0).map((v) => v.size))]
      : parseSizes(product.sizes),
  };
}
