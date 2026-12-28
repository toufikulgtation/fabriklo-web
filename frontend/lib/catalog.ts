/**
 * Fabriklo catalogue — typed single source of truth.
 * Replace placeholder products, prices, and image paths with real assets.
 *
 * To enable true 3D models in the 360° viewer for any product, drop a
 * `.glb` file into `public/models/` and set `glbUrl: "/models/<name>.glb"`.
 * Products without `glbUrl` automatically use the multi-layer CSS 3D
 * thickness viewer (front photo + stacked edge slices + stitched back).
 */

export type Size = "S" | "M" | "L" | "XL";
export const SIZES: readonly Size[] = ["S", "M", "L", "XL"] as const;

export type ProductCategory = "Tops" | "Layers" | "Bottoms" | "Accessories";
export type CategoryFilter = "All" | ProductCategory;
export const FILTERS: readonly CategoryFilter[] = [
  "All",
  "Tops",
  "Layers",
  "Bottoms",
  "Accessories",
] as const;

export interface GarmentFit {
  /** Image width / height aspect ratio */
  ar: number;
  /** Collar top offset (% of garment height) */
  collar: number;
  /** Hanger apex Y inside neckline (% of garment height) */
  apex: number;
  /** Shoulder seam X (% of garment width) */
  sx: number;
  /** Shoulder seam Y (% of garment height) */
  sy: number;
}

export interface Product {
  id: string;
  name: string;
  short: string;
  cat: ProductCategory;
  price: number;
  img: string;
  desc: string;
  colourName: string;
  colourHex: string;
  /** Override colour for the back silhouette in the 360° viewer */
  backTint?: string;
  /** Optional garment geometry for hanger alignment on The Rail */
  fit?: GarmentFit;
  /** Optional path to a GLB 3D model in /public/models for true WebGL 3D view */
  glbUrl?: string;
  /** Backend fields when the product came from the public products API. */
  slug?: string;
  comparePrice?: number | null;
  stock?: number;
  published?: boolean;
  featured?: boolean;
  sizes?: string[];
  /** Original backend category label when it is not a known filter. */
  categoryLabel?: string;
}

export interface LookPiece {
  id: string;
  /** Hotspot X (% of look stage width) */
  x: number;
  /** Hotspot Y (% of look stage height) */
  y: number;
}

export interface Look {
  title: string;
  kicker: string;
  bg: string;
  img: string;
  desc: string;
  pieces: LookPiece[];
}

export interface CategoryCard {
  name: string;
  note: string;
  img: string;
  filter: CategoryFilter;
}

export interface LookbookItem {
  img: string;
  cap: string;
  tile?: boolean;
}

export interface ProductVariant {
  id: string;
  productId?: string;
  colour: string;
  colourHex?: string | null;
  size: Size;
  sku?: string;
  stock: number;
  /** Variant price; null/undefined = inherit product price. */
  price?: number | null;
  comparePrice?: number | null;
  effectivePrice?: number;
  effectiveComparePrice?: number | null;
  active?: boolean;
}

export interface BagItem {
  id: string;
  size: Size;
  qty: number;
  /** Backend variant id when known (preferred by POST /api/orders). */
  variantId?: string;
  colour?: string;
  /** Price snapshot (BDT) captured when the piece was bagged. */
  price?: number;
}

/** Effective unit price for a variant, falling back to the product price. */
export function variantPrice(v: ProductVariant | null | undefined, fallback: number): number {
  if (!v) return fallback;
  if (typeof v.effectivePrice === "number") return v.effectivePrice;
  if (typeof v.price === "number") return v.price;
  return fallback;
}

export const PRODUCTS: readonly Product[] = [
  {
    id: "hoodie",
    name: "Midnight Stitch Hoodie",
    short: "HOODIE",
    cat: "Layers",
    price: 2490,
    img: "/images/hoodie-e50397.png",
    desc: "Oversized fleece · contrast stitch",
    colourName: "Midnight Navy",
    colourHex: "#171544",
    fit: { ar: 0.914, collar: 1, apex: 11, sx: 17, sy: 21 },
  },
  {
    id: "tee",
    name: "Signal Red Boxy Tee",
    short: "BOXY TEE",
    cat: "Tops",
    price: 1290,
    img: "/images/fabriklo-asset-4c4ad2.png",
    desc: "Heavy cotton · dropped shoulder",
    colourName: "Signal Red",
    colourHex: "#ef3f37",
    fit: { ar: 1.01, collar: 2.5, apex: 10.5, sx: 20, sy: 14 },
  },
  {
    id: "overshirt",
    name: "Forest Utility Overshirt",
    short: "OVERSHIRT",
    cat: "Layers",
    price: 2890,
    img: "/images/overshirt-410b10.png",
    desc: "Four-pocket twill · stitch detail",
    colourName: "Forest Green",
    colourHex: "#0a624a",
    fit: { ar: 0.924, collar: 1.5, apex: 9.5, sx: 22, sy: 15 },
  },
  {
    id: "sweatshirt",
    name: "Magenta Crew Sweatshirt",
    short: "CREW",
    cat: "Tops",
    price: 1990,
    img: "/images/sweatshirt-9e1db9.png",
    desc: "Brushed fleece · ribbed hem",
    colourName: "Magenta",
    colourHex: "#b71e48",
    fit: { ar: 0.948, collar: 2, apex: 10.5, sx: 16, sy: 18 },
  },
  {
    id: "polo",
    name: "Mint Stitch Polo",
    short: "POLO",
    cat: "Tops",
    price: 1590,
    img: "/images/polo-afc25e.png",
    desc: "Piqué cotton · tipped collar",
    colourName: "Mint",
    colourHex: "#7dc28d",
    fit: { ar: 0.926, collar: 1, apex: 9, sx: 21, sy: 14 },
  },
  {
    id: "cargo",
    name: "Navy Cargo Trouser",
    short: "CARGO",
    cat: "Bottoms",
    price: 2190,
    img: "/images/cargo-165ab0.png",
    desc: "Six pockets · tapered leg",
    colourName: "Midnight Navy",
    colourHex: "#171544",
  },
  {
    id: "cap",
    name: "Mint Stitch Cap",
    short: "CAP",
    cat: "Accessories",
    price: 790,
    img: "/images/cap-decc00.png",
    desc: "Six-panel · embroidered stitch",
    colourName: "Mint",
    colourHex: "#7dc28d",
  },
  {
    id: "denim",
    name: "Indigo Denim Jacket",
    short: "DENIM",
    cat: "Layers",
    price: 3290,
    img: "/images/denim-3be048.png",
    desc: "Rigid denim · metal buttons",
    colourName: "Indigo",
    colourHex: "#2b3a67",
    fit: { ar: 0.971, collar: 2, apex: 10, sx: 20, sy: 15 },
  },
  {
    id: "tote",
    name: "Magenta Stitch Tote",
    short: "TOTE",
    cat: "Accessories",
    price: 1190,
    img: "/images/tote-cbb2e2.png",
    desc: "Canvas · contrast topstitch",
    colourName: "Magenta",
    colourHex: "#b71e48",
  },
  {
    id: "sneakers",
    name: "Signal Court Sneakers",
    short: "SNEAKERS",
    cat: "Accessories",
    price: 3490,
    img: "/images/sneakers-ba04d5.png",
    desc: "Court profile · stitched panels",
    colourName: "Signal Red",
    colourHex: "#ef3f37",
  },
  {
    id: "knit",
    name: "Forest Rib Knit",
    short: "KNIT",
    cat: "Tops",
    price: 2390,
    img: "/images/knit-c8f6fd.png",
    desc: "Ribbed knit · relaxed fit",
    colourName: "Forest Green",
    colourHex: "#0a624a",
    fit: { ar: 1.057, collar: 3, apex: 11.5, sx: 19, sy: 17 },
  },
  {
    id: "stripe",
    name: "Harbour Stripe Long-Sleeve",
    short: "STRIPE",
    cat: "Tops",
    price: 1490,
    img: "/images/stripe-376580.png",
    desc: "Breton stripe · soft jersey",
    colourName: "Harbour Stripe",
    colourHex: "#2b3a67",
    backTint: "#ece0c4",
    fit: { ar: 1.073, collar: 3.5, apex: 10.5, sx: 20, sy: 14 },
  },
];

const PRODUCT_MAP = new Map<string, Product>(PRODUCTS.map((p) => [p.id, p]));

/**
 * Register backend products so byId() (bag, cart, checkout, orders,
 * wishlist) resolves admin-created ids too. Seeded objects are updated
 * in place so curated homepage sections referencing ORBIT/RAIL show the
 * live name/price/image for matching ids.
 */
export function registerProducts(list: readonly Product[]): void {
  for (const p of list) {
    const existing = PRODUCT_MAP.get(p.id);
    if (existing && existing !== p) {
      Object.assign(existing, p, { fit: p.fit ?? existing.fit, glbUrl: p.glbUrl ?? existing.glbUrl });
    } else {
      PRODUCT_MAP.set(p.id, p);
    }
    if (p.slug && p.slug !== p.id) PRODUCT_MAP.set(p.slug, PRODUCT_MAP.get(p.id) as Product);
  }
}

export function findProduct(id: string): Product | undefined {
  return PRODUCT_MAP.get(id);
}

export function byId(id: string): Product {
  const found = PRODUCT_MAP.get(id);
  if (found) return found;
  // Unknown id (e.g. an admin product in a saved bag before the API
  // list has loaded): render a neutral placeholder instead of crashing.
  return {
    id, name: "Fabriklo piece", short: "FABRIKLO", cat: "Tops", price: 0,
    img: "/images/fabriklo-asset-091867.png", desc: "", colourName: "Fabriklo",
    colourHex: "#171544",
  };
}

export function formatTaka(amount: number): string {
  return "৳" + amount.toLocaleString("en-IN");
}

export const ORBIT_IDS = [
  "hoodie",
  "tee",
  "overshirt",
  "sweatshirt",
  "polo",
  "cargo",
] as const;
export const ORBIT: readonly Product[] = ORBIT_IDS.map(byId);

export const RAIL_IDS = [
  "hoodie",
  "tee",
  "overshirt",
  "sweatshirt",
  "polo",
  "denim",
  "knit",
  "stripe",
] as const;
export const RAIL: readonly Product[] = RAIL_IDS.map(byId);

export const LOOKS: readonly Look[] = [
  {
    title: "Signal Street",
    kicker: "Look 01 — Street",
    bg: "#7dc28d",
    img: "/images/fabriklo-asset-5ac290.png",
    desc: "Signal red over deep navy. The boxy tee does the talking; the cargo keeps it grounded.",
    pieces: [
      { id: "tee", x: 50, y: 33 },
      { id: "cargo", x: 47, y: 66 },
      { id: "sneakers", x: 42, y: 93 },
    ],
  },
  {
    title: "Forest Layer",
    kicker: "Look 02 — Layered",
    bg: "#0a624a",
    img: "/images/look-forest-layer.png",
    desc: "A forest overshirt thrown over mint, finished with a wide cream trouser. Soft outside, sharp underneath.",
    pieces: [
      { id: "overshirt", x: 38, y: 42 },
      { id: "polo", x: 52, y: 38 },
      { id: "tote", x: 78, y: 68 },
    ],
  },
  {
    title: "Midnight Off-Duty",
    kicker: "Look 03 — Off-duty",
    bg: "#171544",
    img: "/images/tote-7df03c.png",
    desc: "The midnight hoodie with a magenta cap for the one loud note. Weekend uniform, sorted.",
    pieces: [
      { id: "cap", x: 50, y: 10 },
      { id: "hoodie", x: 50, y: 38 },
      { id: "sneakers", x: 46, y: 93 },
    ],
  },
];

export const CATS: readonly CategoryCard[] = [
  {
    name: "Tops",
    note: "Tees · Polos · Knits",
    img: "/images/sneakers-48d81c.jpg",
    filter: "Tops",
  },
  {
    name: "Layers",
    note: "Hoodies · Overshirts",
    img: "/images/layers-c8185c.jpg",
    filter: "Layers",
  },
  {
    name: "New Mood",
    note: "Fresh colour stories",
    img: "/images/new-mood-ae642a.jpg",
    filter: "All",
  },
  {
    name: "Bottoms & More",
    note: "Cargos · Accessories",
    img: "/images/bottoms-more-ef639e.jpg",
    filter: "Bottoms",
  },
];

export const LOOKBOOK_ITEMS: readonly LookbookItem[] = [
  { img: "/images/sneakers-48d81c.jpg", cap: "Signal Red" },
  { img: "/images/fabriklo-asset-5ac290.png", cap: "Look 01", tile: true },
  { img: "/images/layers-c8185c.jpg", cap: "Midnight" },
  { img: "/images/sneakers-f29fa8.png", cap: "Look 02", tile: true },
  { img: "/images/new-mood-ae642a.jpg", cap: "Mint Mood" },
  { img: "/images/tote-7df03c.png", cap: "Look 03", tile: true },
  { img: "/images/bottoms-more-ef639e.jpg", cap: "Forest Layer" },
];
