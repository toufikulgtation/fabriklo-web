import { apiUrl } from "./api";
import { SIZES, type BagItem, type ProductVariant, type Size } from "./catalog";
import { cacheVariants, readCachedVariants } from "./store";

export type StockMap = Record<string, number>;
export const STOCK_KEY = "fabriklo_stock_v1";

export interface StockDetail {
  stock: StockMap;
  variantStock: StockMap;
  variants: Record<string, ProductVariant[]>;
}

export function readCachedStock(): StockMap {
  try {
    const raw = window.localStorage.getItem(STOCK_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== "object") return {};
    const out: StockMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>))
      if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.max(0, Math.floor(v));
    return out;
  } catch { return {}; }
}
function cacheStock(stock: StockMap) {
  try { window.localStorage.setItem(STOCK_KEY, JSON.stringify({ ...readCachedStock(), ...stock })); } catch { /* ignore */ }
}

function normaliseVariant(raw: unknown): ProductVariant | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;
  const size = typeof v.size === "string" ? v.size.toUpperCase() : "";
  if (typeof v.id !== "string" || !(SIZES as readonly string[]).includes(size)) return null;
  const price = typeof v.effectivePrice === "number" ? v.effectivePrice
    : typeof v.price === "number" ? v.price : undefined;
  return {
    id: v.id,
    productId: typeof v.productId === "string" ? v.productId : undefined,
    colour: typeof v.colour === "string" && v.colour ? v.colour : "Default",
    colourHex: typeof v.colourHex === "string" ? v.colourHex : null,
    size: size as Size,
    sku: typeof v.sku === "string" ? v.sku : undefined,
    stock: typeof v.stock === "number" ? Math.max(0, Math.floor(v.stock)) : 0,
    price: price ?? null,
    effectivePrice: price,
    comparePrice: typeof v.comparePrice === "number" ? v.comparePrice : null,
    active: v.active !== false,
  };
}

const detailCache = new Map<string, { at: number; promise: Promise<StockDetail | null> }>();

/** GET /api/products/stock?ids= -> { stock, variantStock, variants }. Null = backend off. */
export function fetchStockDetail(ids?: string[]): Promise<StockDetail | null> {
  const key = ids && ids.length ? [...new Set(ids)].sort().join(",") : "*";
  const hit = detailCache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.promise;
  const promise = (async (): Promise<StockDetail | null> => {
    try {
      const q = ids && ids.length ? `?ids=${encodeURIComponent([...new Set(ids)].join(","))}` : "";
      const res = await fetch(apiUrl(`/api/products/stock${q}`), { credentials: "include" });
      if (!res.ok) return null;
      const data = (await res.json()) as { stock?: StockMap; variantStock?: StockMap; variants?: Record<string, unknown[]> };
      if (!data.stock) return null;
      const variants: Record<string, ProductVariant[]> = {};
      for (const [pid, list] of Object.entries(data.variants ?? {})) {
        variants[pid] = (Array.isArray(list) ? list : []).map(normaliseVariant).filter((v): v is ProductVariant => Boolean(v));
      }
      cacheStock(data.stock);
      if (Object.keys(variants).length) cacheVariants(variants);
      return { stock: data.stock, variantStock: data.variantStock ?? {}, variants };
    } catch { return null; }
  })();
  detailCache.set(key, { at: Date.now(), promise });
  return promise;
}

export async function fetchStock(ids?: string[]): Promise<StockMap | null> {
  const detail = await fetchStockDetail(ids);
  return detail ? detail.stock : null;
}

/** Variants for one product: GET /api/products/:id, stock endpoint as backup. */
export async function fetchProductVariants(id: string): Promise<ProductVariant[] | null> {
  try {
    const res = await fetch(apiUrl(`/api/products/${encodeURIComponent(id)}`), { credentials: "include" });
    if (res.ok) {
      const data = (await res.json()) as { product?: { variants?: unknown[] } };
      const list = (data.product?.variants ?? []).map(normaliseVariant).filter((v): v is ProductVariant => Boolean(v));
      if (list.length) { cacheVariants({ [id]: list }); return list; }
      if (data.product) return [];
    }
  } catch { /* fall through */ }
  const detail = await fetchStockDetail([id]);
  return detail ? (detail.variants[id] ?? []) : null;
}

export interface StockCheckLine {
  id: string; productId: string; variantId: string | null;
  size: string | null; colour: string | null; name: string;
  qty: number; stock: number; ok: boolean; outOfStock: boolean; variantMissing?: boolean;
}

/** POST /api/products/stock/check — variant-aware. Null = backend unreachable.
 *  Never adjusts the bag: the user fixes quantities themselves. */
export async function checkStock(items: BagItem[]): Promise<{ ok: boolean; lines: StockCheckLine[] } | null> {
  try {
    const res = await fetch(apiUrl("/api/products/stock/check"), {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: items.map((i) => ({ id: i.id, productId: i.id, variantId: i.variantId, size: i.size, colour: i.colour, qty: i.qty })) }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; lines?: StockCheckLine[] };
    if (!Array.isArray(data.lines)) return null;
    return { ok: Boolean(data.ok), lines: data.lines };
  } catch { return null; }
}

export function stockLineMessage(line: StockCheckLine): string {
  const label = `${line.name}${line.colour ? ` · ${line.colour}` : ""}${line.size ? ` · Size ${line.size}` : ""}`;
  if (line.variantMissing) return `${label} is no longer available in that colour/size — please remove it or pick another.`;
  if (line.stock === 0) return `${label} is out of stock — please remove it from your bag.`;
  return `Only ${line.stock} left of ${label} — please reduce the quantity to ${line.stock} (you have ${line.qty}).`;
}

export function qtyInBag(bag: BagItem[], id: string): number {
  return bag.filter((i) => i.id === id).reduce((s, i) => s + i.qty, 0);
}

export { readCachedVariants };
