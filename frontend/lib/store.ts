import { SIZES, byId, variantPrice, type BagItem, type ProductVariant, type Size } from "@/lib/catalog";

export const BAG_KEY = "fabriklo_bag_v1";
export const WISHLIST_KEY = "fabriklo_wishlist_v1";
export const USER_KEY = "fabriklo-user";
export const PROFILE_KEY = "fabriklo_profile_v1";
export const ADDRESS_KEY = "fabriklo_address_v1";
export const ORDERS_KEY = "fabriklo_orders_v1";
export const LAST_ORDER_KEY = "fabriklo_last_order_v1";
export const RECENT_KEY = "fabriklo_recent_v1";
export const PROMO_KEY = "fabriklo_promo_v1";
export const VARIANTS_KEY = "fabriklo_variants_v1";

export interface FabrikloUser { name: string; id: string; }
export interface Profile { name: string; email: string; phone: string; }
export interface Address { label: string; name: string; phone: string; zone: "dhaka" | "outside"; address: string; }
export interface StoredOrder {
  orderId: string; name: string; phone: string; address: string;
  zone: "dhaka" | "outside"; payment: string; total: number;
  items: BagItem[]; placedAt: string; status: string;
}

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}
function writeJSON(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  try { window.dispatchEvent(new Event("fabriklo-store")); } catch { /* ignore */ }
}

const validSizes = new Set<string>(SIZES);

export function readBag(): BagItem[] {
  const parsed = readJSON<unknown>(BAG_KEY, []);
  if (!Array.isArray(parsed)) return [];
  const out: BagItem[] = [];
  for (const it of parsed) {
    if (!it || typeof it !== "object") continue;
    const b = it as BagItem;
    if (typeof b.id !== "string" || !b.id.trim()) continue; // any backend product id
    if (typeof b.size !== "string" || !validSizes.has(b.size)) continue;
    if (typeof b.qty !== "number" || b.qty < 1 || b.qty > 99) continue;
    out.push({
      id: b.id, size: b.size, qty: Math.floor(b.qty),
      ...(typeof b.variantId === "string" && b.variantId ? { variantId: b.variantId } : {}),
      ...(typeof b.colour === "string" && b.colour ? { colour: b.colour } : {}),
      ...(typeof b.price === "number" && b.price > 0 ? { price: b.price } : {}),
    });
  }
  return out;
}
export function writeBag(items: BagItem[]) { writeJSON(BAG_KEY, items); }
export interface AddToBagOptions { variantId?: string; colour?: string; price?: number; }

/** Cached backend variants (written by lib/stock) — lets homepage / Fit Room
 *  adds attach the right variantId + price snapshot without new props. */
export function readCachedVariants(): Record<string, ProductVariant[]> {
  try {
    const raw = window.localStorage.getItem(VARIANTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, ProductVariant[]>) : {};
  } catch { return {}; }
}
/** Last colour/size a shopper picked per product (homepage grid / quick view
 *  add through bag-drop choreography without variant props). */
export function setPendingVariant(productId: string, variantId: string) {
  try {
    const raw = window.localStorage.getItem("fabriklo_pending_variant_v1");
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[productId] = variantId;
    window.localStorage.setItem("fabriklo_pending_variant_v1", JSON.stringify(map));
  } catch { /* ignore */ }
}
export function readPendingVariant(productId: string): string | undefined {
  try {
    const raw = window.localStorage.getItem("fabriklo_pending_variant_v1");
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return map[productId];
  } catch { return undefined; }
}
export function cacheVariants(map: Record<string, ProductVariant[]>) {
  try {
    window.localStorage.setItem(VARIANTS_KEY, JSON.stringify({ ...readCachedVariants(), ...map }));
  } catch { /* ignore */ }
}

export function addToBag(id: string, size: Size = "M", qty = 1, opts: AddToBagOptions = {}): BagItem[] {
  const bag = readBag();
  // Resolve variant: explicit opts win, else cached variant for id+size(+colour).
  let { variantId, colour, price } = opts;
  const variants = readCachedVariants()[id] ?? [];
  const pendingId = variantId ?? readPendingVariant(id);
  const match =
    (pendingId ? variants.find((v) => v.id === pendingId && v.size === size) : undefined) ??
    (variantId ? variants.find((v) => v.id === variantId) : undefined) ??
    variants.find((v) => v.size === size && (!colour || v.colour.toLowerCase() === colour.toLowerCase()));
  if (match) {
    variantId = variantId ?? match.id;
    colour = colour ?? match.colour;
    price = price ?? variantPrice(match, byId(id).price);
  }
  if (price === undefined) { try { price = byId(id).price; } catch { /* unknown id */ } }
  // Cap by last known stock: variant stock when known, else product stock.
  // Unknown stock = no cap here; cart + checkout re-validate (no auto-adjust).
  let cap = 99;
  try {
    if (match && typeof match.stock === "number") {
      const already = bag.filter((i) => i.variantId === match.id).reduce((sum, i) => sum + i.qty, 0);
      cap = Math.max(0, Math.floor(match.stock) - already);
    } else {
      const raw = window.localStorage.getItem("fabriklo_stock_v1");
      const stock = raw ? (JSON.parse(raw) as Record<string, number>) : {};
      if (typeof stock[id] === "number") {
        const already = bag.filter((i) => i.id === id).reduce((sum, i) => sum + i.qty, 0);
        cap = Math.max(0, Math.floor(stock[id]) - already);
      }
    }
  } catch { /* ignore */ }
  const add = Math.min(qty, cap);
  if (add <= 0) return bag;
  const idx = bag.findIndex((i) => i.id === id && i.size === size &&
    (i.variantId ?? "") === (variantId ?? "") && (i.colour ?? "") === (colour ?? ""));
  if (idx >= 0) bag[idx] = { ...bag[idx], qty: Math.min(99, bag[idx].qty + add), price: price ?? bag[idx].price };
  else bag.push({ id, size, qty: add, ...(variantId ? { variantId } : {}), ...(colour ? { colour } : {}), ...(price ? { price } : {}) });
  writeBag(bag);
  return bag;
}
export function bagCount(): number { return readBag().reduce((s, i) => s + i.qty, 0); }

export function readWishlist(): string[] {
  const parsed = readJSON<unknown>(WISHLIST_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
}
export function writeWishlist(ids: string[]) { writeJSON(WISHLIST_KEY, ids); }
export function toggleWishlist(id: string): string[] {
  const list = readWishlist();
  const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  writeWishlist(next);
  return next;
}

export function readUser(): FabrikloUser | null {
  const u = readJSON<FabrikloUser | null>(USER_KEY, null);
  return u && typeof u.name === "string" && typeof u.id === "string" ? u : null;
}
export function readProfile(user: FabrikloUser): Profile {
  const p = readJSON<Partial<Profile>>(PROFILE_KEY, {});
  return {
    name: p.name || user.name || "",
    email: p.email || (user.id.includes("@") ? user.id : ""),
    phone: p.phone || (user.id.includes("@") ? "" : user.id),
  };
}
export function writeProfile(p: Profile) {
  writeJSON(PROFILE_KEY, p);
  const u = readUser();
  if (u) writeJSON(USER_KEY, { name: p.name || u.name, id: u.id });
}
export function readAddress(): Address {
  const a = readJSON<Partial<Address>>(ADDRESS_KEY, {});
  return { label: a.label || "Home", name: a.name || "", phone: a.phone || "",
    zone: a.zone === "outside" ? "outside" : "dhaka", address: a.address || "" };
}
export function writeAddress(a: Address) { writeJSON(ADDRESS_KEY, a); }

export function readOrders(): StoredOrder[] {
  const parsed = readJSON<unknown>(ORDERS_KEY, []);
  return Array.isArray(parsed) ? (parsed as StoredOrder[]).filter((o) => o && typeof o.orderId === "string") : [];
}
export function readLastOrder(): StoredOrder | null {
  const o = readJSON<StoredOrder | null>(LAST_ORDER_KEY, null);
  if (o && typeof o.orderId === "string") return o;
  const orders = readOrders();
  return orders.length ? orders[0] : null;
}
export function saveOrder(order: StoredOrder) {
  const orders = [order, ...readOrders().filter((o) => o.orderId !== order.orderId)];
  writeJSON(ORDERS_KEY, orders);
  writeJSON(LAST_ORDER_KEY, order);
}

// ---- Recently viewed ----
export function trackView(id: string) {
  if (!id.trim()) return;
  const next = [id, ...readRecentlyViewed().filter((x) => x !== id)].slice(0, 12);
  writeJSON(RECENT_KEY, next);
}
export function readRecentlyViewed(): string[] {
  const parsed = readJSON<unknown>(RECENT_KEY, []);
  return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : [];
}
// ---- Promo code carried cart -> checkout (validated by backend, never trusted) ----
export function readPromoCode(): string {
  try { return (window.localStorage.getItem(PROMO_KEY) ?? "").trim().toUpperCase(); } catch { return ""; }
}
export function writePromoCode(code: string) {
  try {
    if (code.trim()) window.localStorage.setItem(PROMO_KEY, code.trim().toUpperCase());
    else window.localStorage.removeItem(PROMO_KEY);
  } catch { /* ignore */ }
}
