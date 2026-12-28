import { ApiError } from "./auth";
import { API_URL, apiUrl } from "./api";
import {
  PRODUCTS, FILTERS, findProduct, registerProducts,
  type Product, type ProductCategory,
} from "./catalog";
import { POSTS, type BlogPost } from "./blog";

/** Storefront API client (part 2). Every call degrades gracefully:
 *  read calls return null/[] when the backend is off so the local
 *  catalog/blog keep the shop usable; write calls throw ApiError. */

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...init, credentials: "include",
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Try again.");
  return data;
}
const post = <T,>(path: string, body: unknown) =>
  call<T>(path, { method: "POST", body: JSON.stringify(body) });

// ---- Coupons ----
export interface CouponResult {
  valid: boolean; error?: string; code: string; type?: string; value?: number;
  discount: number; shippingDiscount: number;
  subtotal?: number; shipping?: number; total?: number; minSpend?: number;
}

/** POST /api/coupons/validate {code, subtotal, zone}. No hardcoded codes. */
export async function validateCoupon(code: string, subtotal: number, zone: "dhaka" | "outside"): Promise<CouponResult> {
  try {
    const data = await post<CouponResult>("/api/coupons/validate", {
      code: code.trim().toUpperCase(), subtotal, zone,
    });
    return { ...data, discount: data.discount ?? 0, shippingDiscount: data.shippingDiscount ?? 0 };
  } catch (err) {
    // Backend returns 200 {valid:false,error} for bad codes; transport/400
    // errors land here — surface the message, apply no discount.
    return {
      valid: false, code: code.trim().toUpperCase(), discount: 0, shippingDiscount: 0,
      error: err instanceof Error ? err.message : "Could not validate that code. Try again.",
    };
  }
}

// ---- Reviews ----
export interface Review {
  id: string; customerName: string; productId: string;
  rating: number; title: string | null; body: string; createdAt: string;
}
export interface ReviewSummary { count: number; average: number; }

/** GET /api/reviews/product/:id — approved only. Null = backend off. */
export async function fetchReviews(productId: string): Promise<{ items: Review[]; summary: ReviewSummary } | null> {
  try {
    const data = await call<{ items: Review[]; summary: ReviewSummary }>(
      `/api/reviews/product/${encodeURIComponent(productId)}?limit=50`);
    return { items: data.items ?? [], summary: data.summary ?? { count: 0, average: 0 } };
  } catch { return null; }
}

/** POST /api/reviews — stored pending until admin approval. */
export async function submitReview(body: {
  productId: string; name: string; rating: number;
  title?: string; body: string; orderCode?: string;
}): Promise<{ message: string; verifiedOrder?: boolean }> {
  return post("/api/reviews", {
    productId: body.productId, name: body.name.trim(), rating: body.rating,
    title: body.title?.trim() || undefined, body: body.body.trim(),
    orderCode: body.orderCode?.trim().toUpperCase() || undefined,
  });
}

// ---- Returns / exchange ----
export interface ReturnItemInput {
  productId: string; size?: string; qty: number; exchangeSize?: string; variantId?: string;
}
export interface ReturnRequest {
  id: string; orderCode: string; type: string; reason: string;
  details?: string | null; status: string; createdAt: string;
  items: Array<{ productId: string; size?: string | null; qty: number; exchangeSize?: string | null }>;
}

export async function submitReturn(body: {
  orderCode: string; phone: string; type: "return" | "exchange";
  reason: string; details?: string; items: ReturnItemInput[];
}): Promise<ReturnRequest> {
  const data = await post<{ item: ReturnRequest }>("/api/returns", {
    ...body, orderCode: body.orderCode.trim().toUpperCase(),
    details: body.details?.trim() || undefined,
  });
  return data.item;
}

/** GET /api/returns/mine (auth). Empty when signed out / backend off. */
export async function fetchMyReturns(): Promise<ReturnRequest[]> {
  try {
    const data = await call<{ items: ReturnRequest[] }>("/api/returns/mine");
    return data.items ?? [];
  } catch { return []; }
}

/** GET /api/returns?orderCode&phone — guest status lookup. */
export async function fetchGuestReturns(orderCode: string, phone: string): Promise<ReturnRequest[]> {
  const q = `?orderCode=${encodeURIComponent(orderCode.trim().toUpperCase())}&phone=${encodeURIComponent(phone.trim())}`;
  const data = await call<{ items: ReturnRequest[] }>(`/api/returns${q}`);
  return data.items ?? [];
}

// ---- Search suggestions ----
export interface SuggestProduct { id: string; name: string; img: string; price: number; cat: string; colourName?: string; stock?: number; }
export interface SuggestCategory { id: string; name: string; slug?: string; }
export interface SuggestBlog { id: string; slug: string; title: string; category?: string; cover?: string; }
export interface Suggestions { products: SuggestProduct[]; categories: SuggestCategory[]; blog: SuggestBlog[]; }

export function localSuggestions(q: string): Suggestions {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2) return { products: [], categories: [], blog: [] };
  return {
    products: (cachedProducts ?? PRODUCTS)
      .filter((p) => `${p.name} ${p.cat} ${p.colourName} ${p.desc}`.toLowerCase().includes(needle))
      .slice(0, 6)
      .map((p) => ({ id: p.id, name: p.name, img: p.img, price: p.price, cat: p.cat, colourName: p.colourName })),
    categories: FILTERS.filter((c) => c !== "All" && c.toLowerCase().includes(needle))
      .map((c) => ({ id: c, name: c, slug: c })),
    blog: POSTS
      .filter((p) => `${p.title} ${p.cat} ${p.excerpt}`.toLowerCase().includes(needle))
      .slice(0, 4)
      .map((p) => ({ id: p.slug, slug: p.slug, title: p.title, category: p.cat, cover: p.img })),
  };
}

/** GET /api/search/suggest?q= with local-catalog fallback. */
export async function fetchSuggestions(q: string, signal?: AbortSignal): Promise<Suggestions> {
  if (q.trim().length < 2) return { products: [], categories: [], blog: [] };
  try {
    const res = await fetch(apiUrl(`/api/search/suggest?q=${encodeURIComponent(q.trim())}&limit=6`),
      { credentials: "include", signal });
    if (!res.ok) return localSuggestions(q);
    const data = (await res.json()) as Partial<Suggestions>;
    const out: Suggestions = {
      products: (data.products ?? []).filter((x) => !isUnpublished(x as unknown as Record<string, unknown>)),
      categories: data.categories ?? [],
      blog: (data.blog ?? []).filter((x) => !isUnpublished(x as unknown as Record<string, unknown>)),
    };
    // Backend up but empty (e.g. unseeded) — local hits are more useful.
    if (!out.products.length && !out.categories.length && !out.blog.length) return localSuggestions(q);
    return out;
  } catch {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    return localSuggestions(q);
  }
}

// ---- Blog ----
const BLOG_COLOURS = ["#EF3F37", "#0A624A", "#B71E48", "#171544", "#2B3A67", "#7DC28D"];

function mapApiPost(raw: Record<string, unknown>, i: number): BlogPost | null {
  const slug = typeof raw.slug === "string" ? raw.slug : "";
  const title = typeof raw.title === "string" ? raw.title : "";
  if (!slug || !title) return null;
  const content = typeof raw.content === "string" ? raw.content : "";
  const body = Array.isArray(raw.body)
    ? raw.body.filter((x): x is string => typeof x === "string")
    : content.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
  const local = POSTS.find((p) => p.slug === slug);
  const created = typeof raw.createdAt === "string" ? new Date(raw.createdAt) : null;
  const words = content.split(/\s+/).filter(Boolean).length;
  return {
    slug, title,
    cat: ((typeof raw.category === "string" && raw.category) || (typeof raw.cat === "string" && raw.cat) || local?.cat || "Styling") as BlogPost["cat"],
    img: (typeof raw.cover === "string" && raw.cover) || (typeof raw.img === "string" && raw.img) || (typeof raw.image === "string" && raw.image) || local?.img || "/images/new-mood-ae642a.jpg",
    colour: local?.colour ?? BLOG_COLOURS[i % BLOG_COLOURS.length],
    date: created && !Number.isNaN(+created)
      ? created.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
      : local?.date ?? "",
    read: `${Math.max(1, Math.round(words / 180))} min read`,
    excerpt: (typeof raw.excerpt === "string" && raw.excerpt) || local?.excerpt || (body[0] ? `${body[0].slice(0, 160)}${body[0].length > 160 ? "…" : ""}` : ""),
    body: body.length ? body : local?.body ?? [],
    tips: Array.isArray(raw.tips) ? raw.tips.filter((x): x is string => typeof x === "string") : local?.tips ?? [],
    productIds: Array.isArray(raw.productIds)
      ? raw.productIds.filter((x): x is string => typeof x === "string")
      : local?.productIds ?? [],
  };
}

/** GET /api/blog — published posts. [] = API online, none published; null = offline (seeded fallback). */
export async function fetchBlogPosts(): Promise<BlogPost[] | null> {
  try {
    const data = await call<{ items: Array<Record<string, unknown>> }>("/api/blog?limit=50");
    const posts = (data.items ?? []).filter((r) => !isUnpublished(r)).map(mapApiPost).filter((p): p is BlogPost => Boolean(p));
    return posts;
  } catch { return null; }
}

export async function fetchBlogPost(slug: string): Promise<BlogPost | null> {
  try {
    const data = await call<{ item: Record<string, unknown> }>(`/api/blog/${encodeURIComponent(slug)}`);
    return data.item && !isUnpublished(data.item) ? mapApiPost(data.item, 0) : null;
  } catch { return null; }
}


// ---- Public products (P0 #1, #3, #4) ----
type Raw = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** True when a backend record is explicitly unpublished/hidden. */
export function isUnpublished(raw: Raw): boolean {
  if (raw.published === false || raw.isPublished === false || raw.visible === false) return true;
  const status = str(raw.status).toLowerCase();
  return ["draft", "unpublished", "hidden", "inactive", "archived"].includes(status);
}

function normaliseCat(rawCat: string, name: string): { cat: ProductCategory; label?: string } {
  const known: ProductCategory[] = ["Tops", "Layers", "Bottoms", "Accessories"];
  const hit = known.find((c) => c.toLowerCase() === rawCat.trim().toLowerCase());
  if (hit) return { cat: hit };
  const hay = `${rawCat} ${name}`.toLowerCase();
  let cat: ProductCategory = "Tops";
  if (/hoodie|overshirt|jacket|layer|coat|sweatshirt/.test(hay)) cat = "Layers";
  else if (/cargo|trouser|pant|jean|short|bottom/.test(hay)) cat = "Bottoms";
  else if (/cap|tote|bag|sneaker|shoe|accessor|belt|sock/.test(hay)) cat = "Accessories";
  return { cat, label: rawCat.trim() || undefined };
}

function assetUrl(v: string): string {
  if (!v) return "";
  if (/^(https?:)?\/\//.test(v) || v.startsWith("/") || v.startsWith("data:")) return v;
  return API_URL ? `${API_URL}/${v.replace(/^\/+/, "")}` : `/${v.replace(/^\/+/, "")}`;
}

export function mapApiProduct(raw: Raw): Product | null {
  const id = str(raw.id) || str(raw.slug) || str(raw._id);
  const name = str(raw.name) || str(raw.title);
  if (!id || !name) return null;
  const seeded = PRODUCTS.find((p) => p.id === id || p.id === str(raw.slug));
  const rawCat = str(raw.cat) || str(raw.category) || str(raw.categoryName);
  const { cat, label } = normaliseCat(rawCat || seeded?.cat || "", name);
  const colourName = str(raw.colourName) || str(raw.colorName) || str(raw.colour) || str(raw.color) || seeded?.colourName || "Fabriklo";
  return {
    id, name,
    short: str(raw.short) || seeded?.short || name.toUpperCase().slice(0, 14),
    cat,
    price: num(raw.price) ?? seeded?.price ?? 0,
    img: assetUrl(str(raw.img) || str(raw.image) || str(raw.imageUrl) || str(raw.cover)) || seeded?.img || "/images/fabriklo-asset-091867.png",
    desc: str(raw.desc) || str(raw.description) || seeded?.desc || "",
    colourName,
    colourHex: str(raw.colourHex) || str(raw.colorHex) || seeded?.colourHex || "#171544",
    backTint: seeded?.backTint,
    fit: seeded?.fit,
    glbUrl: str(raw.glbUrl) || seeded?.glbUrl,
    slug: str(raw.slug) || undefined,
    comparePrice: num(raw.comparePrice) ?? null,
    stock: num(raw.stock),
    published: raw.published !== false,
    featured: raw.featured === true,
    sizes: Array.isArray(raw.sizes) ? raw.sizes.filter((x): x is string => typeof x === "string") : undefined,
    categoryLabel: label,
  };
}

function extractList(data: unknown, keys: string[]): Raw[] | null {
  if (Array.isArray(data)) return data as Raw[];
  if (data && typeof data === "object") {
    for (const k of keys) {
      const v = (data as Raw)[k];
      if (Array.isArray(v)) return v as Raw[];
    }
  }
  return null;
}

let cachedProducts: Product[] | null = null;
let productsPromise: Promise<{ products: Product[]; source: "api" | "fallback" }> | null = null;
export const getCachedProducts = (): Product[] | null => cachedProducts;

/**
 * GET /api/products — admin-published products for the storefront.
 * Unpublished records are filtered client-side too. The seeded catalog
 * is used only when the API is unreachable / errors (logged, never
 * labelled in the UI); a successful empty response stays empty.
 */
export function fetchPublicProducts(): Promise<{ products: Product[]; source: "api" | "fallback" }> {
  if (productsPromise) return productsPromise;
  productsPromise = (async () => {
    for (const path of ["/api/products?limit=100", "/api/products"]) {
      try {
        const res = await fetch(apiUrl(path), { credentials: "include" });
        if (!res.ok) continue;
        const list = extractList(await res.json().catch(() => null), ["items", "products", "data"]);
        if (!list) continue;
        const products = list.filter((r) => !isUnpublished(r))
          .map(mapApiProduct).filter((p): p is Product => Boolean(p));
        cachedProducts = products;
        registerProducts(products);
        return { products, source: "api" as const };
      } catch { /* try next / fallback below */ }
    }
    console.warn("[Fabriklo] Products API unreachable — showing the built-in catalog until it is back.");
    productsPromise = null; // allow a later retry
    return { products: [...PRODUCTS], source: "fallback" as const };
  })();
  return productsPromise;
}

/** One product by id/slug. source "api" + null product = not found/unpublished. */
export async function fetchPublicProduct(
  id: string,
): Promise<{ product: Product | null; source: "api" | "fallback" }> {
  try {
    const res = await fetch(apiUrl(`/api/products/${encodeURIComponent(id)}`), { credentials: "include" });
    if (res.status === 404) return { product: null, source: "api" };
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as Raw | null;
      const raw = (data?.product ?? data?.item ?? data) as Raw | null;
      if (raw && typeof raw === "object") {
        if (isUnpublished(raw)) return { product: null, source: "api" };
        const product = mapApiProduct(raw);
        if (product) { registerProducts([product]); return { product, source: "api" }; }
      }
    }
  } catch { /* fallback below */ }
  const list = await fetchPublicProducts();
  const found = list.products.find((p) => p.id === id || p.slug === id) ?? findProduct(id) ?? null;
  return { product: found, source: list.source };
}

// ---- Public settings (P0 #8) ----
export interface PublicSettings {
  dhakaCharge: number;
  outsideCharge: number;
  freeAbove: number | null;
  paymentMethods: { cod: boolean; bkash: boolean; card: boolean };
  source: "api" | "fallback";
}
export const DEFAULT_SETTINGS: PublicSettings = {
  dhakaCharge: 60, outsideCharge: 120, freeAbove: null,
  paymentMethods: { cod: true, bkash: false, card: false },
  source: "fallback",
};

function pickNum(obj: Raw, keys: string[]): number | undefined {
  for (const k of keys) { const n = num(obj[k]); if (n !== undefined) return n; }
  return undefined;
}
function pickBool(obj: Raw, keys: string[]): boolean | undefined {
  for (const k of keys) if (typeof obj[k] === "boolean") return obj[k] as boolean;
  return undefined;
}

export async function fetchPublicSettings(): Promise<PublicSettings> {
  try {
    const res = await fetch(apiUrl("/api/settings/public"), { credentials: "include" });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json().catch(() => null)) as Raw | null;
    if (!data) throw new Error("empty");
    const root = (data.settings ?? data.values ?? data) as Raw;
    const delivery = (root.delivery ?? {}) as Raw;
    const payment = (root.payment ?? root.payments ?? {}) as Raw;
    const flat: Raw = { ...root, ...delivery, ...payment };
    const methods = { cod: true, bkash: false, card: false };
    const list = (root.paymentMethods ?? payment.methods ?? root.methods) as unknown;
    if (Array.isArray(list)) {
      methods.cod = methods.bkash = methods.card = false;
      for (const m of list) {
        const id = typeof m === "string" ? m.toLowerCase()
          : str((m as Raw)?.id || (m as Raw)?.key || (m as Raw)?.name).toLowerCase();
        const enabled = typeof m === "object" && m !== null ? (m as Raw).enabled !== false : true;
        if (!enabled) continue;
        if (id.includes("cod") || id.includes("cash")) methods.cod = true;
        else if (id.includes("bkash")) methods.bkash = true;
        else if (id.includes("card") || id.includes("nagad") || id.includes("ssl")) methods.card = true;
      }
    } else {
      methods.cod = pickBool(flat, ["cod", "cashOnDelivery", "codEnabled"]) ?? true;
      methods.bkash = pickBool(flat, ["bkash", "bkashEnabled"]) ?? false;
      methods.card = pickBool(flat, ["card", "cardPayment", "cardEnabled"]) ?? false;
    }
    return {
      dhakaCharge: pickNum(flat, ["dhakaCharge", "insideDhakaCharge", "deliveryDhaka", "shippingDhaka", "dhaka"]) ?? 60,
      outsideCharge: pickNum(flat, ["outsideCharge", "outsideDhakaCharge", "deliveryOutside", "shippingOutside", "outside"]) ?? 120,
      freeAbove: pickNum(flat, ["freeAbove", "freeDeliveryAbove", "freeShippingThreshold", "freeShippingAbove"]) ?? null,
      paymentMethods: methods,
      source: "api",
    };
  } catch {
    console.warn("[Fabriklo] Settings API unreachable — using default delivery charges and Cash on Delivery.");
    return DEFAULT_SETTINGS;
  }
}

// ---- Newsletter + contact (P0 #6): success only on 2xx ----
export async function subscribeNewsletter(email: string): Promise<void> {
  await post("/api/newsletter", { email: email.trim() });
}
export async function sendContactMessage(body: {
  name: string; email?: string; phone: string; subject: string; message: string;
}): Promise<void> {
  await post("/api/contact", {
    name: body.name.trim(), email: body.email?.trim() || undefined,
    phone: body.phone.trim(), subject: body.subject.trim(), message: body.message.trim(),
  });
}
