import { API_URL } from "./auth";
import { formatTaka } from "./catalog";

export { formatTaka };
export const ADMIN_BASE = `${API_URL}/api/admin`;

export class AdminError extends Error {
  kind: "network" | "http";
  status?: number;
  constructor(message: string, kind: "network" | "http", status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}
export const isNetworkError = (e: unknown): boolean =>
  e instanceof AdminError && e.kind === "network";
export const errMsg = (e: unknown): string =>
  e instanceof Error ? e.message : "Something went wrong. Try again.";
/** HTTP status of an AdminError, when the server answered at all. */
export const errorStatus = (e: unknown): number | undefined =>
  e instanceof AdminError ? e.status : undefined;
/** True when the backend is unreachable or the endpoint does not exist yet
 *  (404/501) — screens show preview data with changes disabled instead of
 *  a hard error, same as the existing offline pattern. */
export const isBackendOff = (e: unknown): boolean =>
  isNetworkError(e) || errorStatus(e) === 404 || errorStatus(e) === 501;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${ADMIN_BASE}${path}`, {
      ...init,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new AdminError("Cannot reach the admin server.", "network");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new AdminError(data.error ?? "Something went wrong. Try again.", "http", res.status);
  return data;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export interface Paged<T> { items: T[]; total: number; page: number; pages: number }

export interface AdminProduct {
  id: string; name: string; short?: string; cat: string; price: number;
  comparePrice?: number | null; img: string; desc: string;
  colourName?: string; colourHex?: string; stock: number;
  featured?: boolean; published?: boolean; sizes?: string[] | string; sku?: string;
  variants?: AdminVariant[]; variantStock?: number; hasVariants?: boolean;
}
export interface AdminVariant {
  id: string; productId: string; colour: string; colourHex?: string | null;
  size: string; sku: string; price?: number | null; comparePrice?: number | null;
  effectivePrice?: number; effectiveComparePrice?: number | null;
  stock: number; active: boolean;
  product?: { id: string; name: string; price?: number; comparePrice?: number | null; img?: string } | null;
}
export interface AdminCategory {
  id: string; name: string; slug: string; visible: boolean; sort?: number; productCount?: number;
}
export interface OrderItem {
  id: string; size?: string; qty: number; unitPrice: number;
  product?: { name: string; img?: string } | null; name?: string;
}
export interface AdminOrder {
  id: string; orderCode: string; customerName: string; phone?: string; email?: string | null;
  zone?: string; address?: string; paymentMethod?: string;
  subtotal: number; discount?: number; shipping?: number; total: number;
  status: string; createdAt: string; items?: OrderItem[];
}
export interface AdminCustomer {
  id: string; name: string; phone?: string; email?: string | null; role?: string;
  phoneVerified?: boolean; address?: string | null; addressZone?: string | null;
  createdAt?: string; orderCount?: number; totalSpent?: number;
}
export interface AdminCoupon {
  id: string; code: string; type: string; value: number; used?: number;
  minSpend?: number; usageLimit?: number | null;
  startsAt?: string | null; expiresAt?: string | null; active: boolean;
}
export interface AdminReview {
  id: string; customerName?: string; name?: string; productName?: string;
  product?: { name: string } | null; rating: number; comment?: string; body?: string;
  title?: string | null; orderCode?: string | null; productId?: string;
  status: string; createdAt?: string;
}
export interface AdminReturnItem {
  productId: string; variantId?: string | null; size?: string | null; qty: number;
  exchangeSize?: string | null; exchangeColour?: string | null;
}
export interface AdminReturn {
  id: string; orderId?: string; orderCode: string; customerName: string;
  phone?: string; email?: string | null; type: string; reason: string;
  details?: string | null; items: AdminReturnItem[] | unknown; status: string;
  adminNote?: string | null; restocked?: boolean; createdAt?: string; updatedAt?: string;
  order?: { id: string; orderCode: string; total: number; status: string;
    customerName?: string; phone?: string; address?: string; zone?: string;
    items?: OrderItem[] } | null;
}
export interface NewsletterCampaign {
  id: string; subject: string; body?: string; status: string;
  recipientCount?: number; sentCount?: number; failedCount?: number;
  error?: string | null; sentAt?: string | null; createdAt?: string;
}
export interface CampaignResult {
  item: NewsletterCampaign; smtpConfigured: boolean; message?: string;
}
export interface AdminBlogPost {
  id: string; slug: string; title: string; category: string; cover?: string; img?: string;
  content: string; tags?: string[] | string; status: string; createdAt?: string; updatedAt?: string;
}
export interface AdminMedia { id: string; name: string; url: string; kind?: string; size?: number | string; thumbUrl?: string | null }
export interface CutoutInfo {
  applied?: boolean; method?: string | null; warning?: string | null;
  originalUrl?: string | null;
}
export interface UploadResult {
  item: AdminMedia; url: string; thumbUrl: string | null;
  sizeKb: number; originalKb: number; storage: "supabase" | "data-url"; warning: string | null;
  /** Background-removal result, when the upload asked for `cutout: true`.
   *  Field names are read tolerantly (nested or flat) by the admin UI. */
  cutout?: CutoutInfo | boolean;
  cutoutMethod?: string | null; cutoutWarning?: string | null;
  method?: string | null; originalUrl?: string | null;
}
/** Homepage hero slide. Extra alias fields cover backend naming variants;
 *  the UI normalises them before rendering. */
export interface HeroSlide {
  id: string; title: string; tagline?: string | null; subtitle?: string | null;
  image?: string | null; img?: string | null; imageUrl?: string | null;
  productId?: string | null;
  product?: { id: string; name: string; price?: number; img?: string } | null;
  ctaLabel?: string | null; ctaText?: string | null; cta?: string | null;
  ctaHref?: string | null; ctaUrl?: string | null; href?: string | null;
  active?: boolean; isActive?: boolean; published?: boolean;
  sort?: number; sortOrder?: number; position?: number;
  createdAt?: string; updatedAt?: string;
}
/** One editable homepage content block, keyed by section
 *  (marquee / categories / lookbook / story / newsletter / footer).
 *  The value shape per key is owned by the Content screen forms. */
export type ContentValue = Record<string, unknown> | unknown[] | string;
export type ContentMap = Record<string, ContentValue>;
export interface NewsletterItem { id: string; email: string; source?: string; createdAt?: string; status?: string }
export interface AdminRoleUser {
  id: string; name: string; phone?: string; email?: string | null;
  role?: string; adminRole?: string; lastActive?: string | null; lastActiveAt?: string | null; createdAt?: string;
}
export interface AdminNotification {
  id: string; title: string; body?: string; read: boolean; createdAt: string; kind?: string;
  link?: string | null;
}
export interface AuditItem {
  id: string; adminName?: string; action: string; details?: string; createdAt: string;
}
export interface StatsResponse {
  stats: { totalSales: number; orders: number; customers: number; pending: number; lowStock: number; pendingReturns?: number; lowStockVariants?: number };
  chart: number[];
  recentOrders: AdminOrder[];
  lowStockProducts: AdminProduct[];
  topProducts: { name: string; units: number; revenue: number }[];
  reports: { revenue: number; avgOrder: number; conversion: number; returnRate: number };
}
export type SettingValue = string | number | boolean;
export type SettingsValues = Record<string, SettingValue>;

/* ---------- CMS contract adapter ----------
 * Backend canonical shapes (backend/src/lib/content-defaults.ts,
 * backend/src/routes/cms.ts) are the stored/public contract. The admin
 * Content screen edits a flatter shape (single title, subtitle,
 * item title/subtitle/image/href, footer column title, copyright).
 * Translation lives here so neither the backend nor the screen forms
 * need to change, and saved blocks stay canonical for GET /api/content:
 *   categories/lookbook/story/newsletter title+titleAccent <-> title
 *   categories/lookbook intro <-> subtitle
 *   category item {name,note,img,filter} <-> {title,subtitle,image,href}
 *   lookbook item {img,cap,caption,tile} <-> {title,subtitle,image,href}
 *   story step {n,title,text} <-> {title,body}
 *   footer column heading <-> title, bottomText <-> copyright
 * Fields the form does not edit (label, ghost, endText, logo, success
 * copy, tile, imageAlt, ...) are preserved from the last load. */
type Rec = Record<string, unknown>;
const asRec = (v: unknown): Rec =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {};
const strOf = (v: unknown): string => (typeof v === "string" ? v : "");
const firstStr = (r: Rec, keys: string[]): string => {
  for (const k of keys) if (typeof r[k] === "string" && r[k]) return r[k] as string;
  return "";
};
const joinTitle = (r: Rec): string => {
  const title = firstStr(r, ["title", "heading"]);
  const accent = strOf(r.titleAccent);
  return accent && title && !title.endsWith(accent) ? `${title} ${accent}` : title;
};
/** Split a joined admin title back into title/titleAccent when it still
 *  ends with the previously stored accent; otherwise store it whole. */
const splitTitle = (full: string, cached: Rec): { title: string; titleAccent: string } => {
  const accent = strOf(cached.titleAccent);
  if (accent && full.length > accent.length && full.endsWith(accent)) {
    return { title: full.slice(0, -accent.length).trim(), titleAccent: accent };
  }
  return { title: full, titleAccent: "" };
};
const itemList = (v: unknown): Rec[] =>
  Array.isArray(v) ? v.map(asRec) : [];

/** Last canonical value seen per key, for preserving unedited fields. */
const canonicalCache = new Map<string, Rec>();

function contentToAdmin(key: string, value: unknown): ContentValue {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    canonicalCache.set(key, value as Rec);
  }
  const v = asRec(value);
  switch (key) {
    case "marquee": {
      const raw = Array.isArray(value) ? value : Array.isArray(v.items) ? v.items : [];
      const items = raw
        .map((x) => (typeof x === "string" ? x : firstStr(asRec(x), ["text", "label", "title"])))
        .filter(Boolean);
      return { items: items.length ? items : strOf(v.text).split("\n").map((s) => s.trim()).filter(Boolean) };
    }
    case "categories":
      return {
        title: joinTitle(v),
        subtitle: firstStr(v, ["intro", "subtitle", "subtext"]),
        items: itemList(v.items).map((i) => {
          const filter = strOf(i.filter);
          return {
            title: firstStr(i, ["name", "title"]),
            subtitle: firstStr(i, ["note", "subtitle", "caption"]),
            image: firstStr(i, ["img", "image", "imageUrl"]),
            href: strOf(i.href) || (filter && filter !== "All" ? `/shop?cat=${filter}` : "/shop"),
          };
        }),
      };
    case "lookbook":
      return {
        title: joinTitle(v),
        subtitle: firstStr(v, ["intro", "subtitle", "subtext"]),
        items: itemList(v.items).map((i) => ({
          title: firstStr(i, ["cap", "title", "name"]),
          subtitle: firstStr(i, ["caption", "subtitle"]),
          image: firstStr(i, ["img", "image", "imageUrl"]),
          href: strOf(i.href) || "/lookbook",
        })),
      };
    case "story":
      return {
        label: strOf(v.label),
        title: joinTitle(v),
        body: firstStr(v, ["body", "text"]),
        image: firstStr(v, ["image", "img"]),
        steps: itemList(v.steps).map((s) => ({
          title: strOf(s.title),
          body: firstStr(s, ["text", "body"]),
        })),
      };
    case "newsletter":
      return {
        label: strOf(v.label),
        title: joinTitle(v),
        body: firstStr(v, ["body", "text"]),
        buttonLabel: firstStr(v, ["buttonLabel", "buttonText", "button"]),
        placeholder: strOf(v.placeholder),
      };
    case "footer":
      return {
        tagline: strOf(v.tagline),
        copyright: firstStr(v, ["bottomText", "copyright"]),
        columns: itemList(v.columns).map((c) => ({
          title: firstStr(c, ["heading", "title"]),
          links: itemList(c.links).map((l) => ({
            label: firstStr(l, ["label", "title"]),
            href: firstStr(l, ["href", "url"]),
          })),
        })),
      };
    default:
      return value as ContentValue;
  }
}

function contentToCanonical(key: string, value: ContentValue): ContentValue {
  const cached = canonicalCache.get(key) ?? {};
  const v = asRec(value);
  switch (key) {
    case "marquee": {
      const raw = Array.isArray(value) ? value : Array.isArray(v.items) ? v.items : [];
      return {
        items: raw
          .map((x) => (typeof x === "string" ? x.trim() : firstStr(asRec(x), ["text", "label", "title"])))
          .filter(Boolean),
      };
    }
    case "categories": {
      const cachedItems = itemList(cached.items);
      const out: Rec = {
        ...cached,
        ...splitTitle(strOf(v.title).trim(), cached),
        intro: strOf(v.subtitle).trim(),
        items: itemList(v.items).map((i, idx) => {
          const name = firstStr(i, ["title", "name"]).trim();
          const href = strOf(i.href).trim();
          const cat = href.match(/[?&]cat=([^&]+)/)?.[1];
          const filter = cat
            ? decodeURIComponent(cat)
            : ["Tops", "Layers", "Bottoms", "Accessories"].includes(name)
              ? name
              : strOf(cachedItems[idx]?.filter) || "All";
          return {
            name,
            note: strOf(i.subtitle).trim(),
            img: firstStr(i, ["image", "img"]).trim(),
            filter,
            href: href || (filter !== "All" ? `/shop?cat=${filter}` : "/shop"),
          };
        }),
      };
      delete out.subtitle;
      return out as ContentValue;
    }
    case "lookbook": {
      const cachedItems = itemList(cached.items);
      const out: Rec = {
        ...cached,
        ...splitTitle(strOf(v.title).trim(), cached),
        intro: strOf(v.subtitle).trim(),
        items: itemList(v.items).map((i, idx) => ({
          img: firstStr(i, ["image", "img"]).trim(),
          cap: firstStr(i, ["title", "cap", "name"]).trim(),
          caption: strOf(i.subtitle).trim(),
          tile: typeof cachedItems[idx]?.tile === "boolean" ? cachedItems[idx].tile : false,
          href: strOf(i.href).trim() || "/lookbook",
        })),
      };
      delete out.subtitle;
      return out as ContentValue;
    }
    case "story":
      return {
        ...cached,
        label: strOf(v.label).trim(),
        ...splitTitle(strOf(v.title).trim(), cached),
        body: strOf(v.body).trim(),
        image: firstStr(v, ["image", "img"]).trim(),
        steps: itemList(v.steps).map((s, idx) => ({
          n: String(idx + 1).padStart(2, "0"),
          title: strOf(s.title).trim(),
          text: firstStr(s, ["body", "text"]).trim(),
        })),
      } as ContentValue;
    case "newsletter":
      return {
        ...cached,
        label: strOf(v.label).trim(),
        ...splitTitle(strOf(v.title).trim(), cached),
        body: strOf(v.body).trim(),
        placeholder: strOf(v.placeholder).trim(),
        buttonLabel: firstStr(v, ["buttonLabel", "buttonText", "button"]).trim(),
      } as ContentValue;
    case "footer": {
      const out: Rec = {
        ...cached,
        tagline: strOf(v.tagline).trim(),
        columns: itemList(v.columns).map((c) => ({
          heading: firstStr(c, ["title", "heading"]).trim(),
          links: itemList(c.links).map((l) => ({
            label: firstStr(l, ["label", "title"]).trim(),
            href: firstStr(l, ["href", "url"]).trim(),
          })),
        })),
        bottomText: firstStr(v, ["copyright", "bottomText"]).trim(),
      };
      delete out.copyright;
      return out as ContentValue;
    }
    default:
      return value;
  }
}

/** Canonical hero-slide body: the backend reads only
 *  {productId,title,tagline,imageUrl,ctaLabel,ctaHref,sortOrder,active},
 *  so admin aliases (image/img, subtitle, ctaText, ctaUrl, sort, ...)
 *  are translated here. Only fields the caller sent are included, so
 *  partial PATCHes stay partial. */
function heroBodyCanonical(b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const put = (key: string, aliases: string[]) => {
    for (const a of aliases) {
      if (b[a] !== undefined) { out[key] = b[a]; return; }
    }
  };
  put("title", ["title"]);
  put("tagline", ["tagline", "subtitle"]);
  put("imageUrl", ["imageUrl", "image", "img"]);
  put("ctaLabel", ["ctaLabel", "ctaText", "cta"]);
  put("ctaHref", ["ctaHref", "ctaUrl", "href"]);
  put("sortOrder", ["sortOrder", "sort", "position"]);
  put("active", ["active", "isActive", "published"]);
  if (b.productId !== undefined) out.productId = b.productId || null;
  return out;
}

export const adminApi = {
  stats: () => call<StatsResponse>("/stats"),
  products: (p: { q?: string; cat?: string; page?: number; limit?: number } = {}) =>
    call<Paged<AdminProduct>>(`/products${qs(p)}`),
  product: (id: string) => call<{ product: AdminProduct } | { item: AdminProduct } | AdminProduct>(`/products/${encodeURIComponent(id)}`),
  createProduct: (b: Record<string, unknown>) =>
    call<{ product?: AdminProduct; item?: AdminProduct }>("/products", { method: "POST", body: JSON.stringify(b) }),
  updateProduct: (id: string, b: Record<string, unknown>) =>
    call<{ product: AdminProduct }>(`/products/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteProduct: (id: string) =>
    call<{ ok: true }>(`/products/${encodeURIComponent(id)}`, { method: "DELETE" }),

  productVariants: (productId: string) =>
    call<{ items: AdminVariant[]; product?: AdminProduct }>(`/products/${encodeURIComponent(productId)}/variants`),
  createVariant: (productId: string, b: Record<string, unknown>) =>
    call<{ item: AdminVariant }>(`/products/${encodeURIComponent(productId)}/variants`, { method: "POST", body: JSON.stringify(b) }),
  generateVariants: (productId: string, b: { colours: string[]; sizes: string[]; stockPerVariant?: number }) =>
    call<{ created: number; items: AdminVariant[] }>(`/products/${encodeURIComponent(productId)}/variants/generate`, { method: "POST", body: JSON.stringify(b) }),
  variants: (p: { lowStock?: boolean; q?: string; productId?: string } = {}) =>
    call<{ items: AdminVariant[] }>(`/variants${qs({ lowStock: p.lowStock ? 1 : undefined, q: p.q, productId: p.productId })}`),
  updateVariant: (id: string, b: Record<string, unknown>) =>
    call<{ item: AdminVariant }>(`/variants/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteVariant: (id: string) =>
    call<{ ok: true }>(`/variants/${encodeURIComponent(id)}`, { method: "DELETE" }),
  updateVariantStock: (id: string, stock: number) =>
    call<{ item: AdminVariant }>(`/inventory/variants/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ stock }) }),

  returns: (p: { status?: string; q?: string; page?: number; limit?: number } = {}) =>
    call<Paged<AdminReturn>>(`/returns${qs(p)}`),
  returnRequest: (id: string) =>
    call<{ item: AdminReturn }>(`/returns/${encodeURIComponent(id)}`),
  updateReturn: (id: string, b: { status?: string; adminNote?: string | null; restock?: boolean }) =>
    call<{ item: AdminReturn }>(`/returns/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(b) }),

  categories: () => call<{ items: AdminCategory[] }>("/categories"),
  createCategory: (b: Record<string, unknown>) =>
    call<{ category: AdminCategory }>("/categories", { method: "POST", body: JSON.stringify(b) }),
  updateCategory: (id: string, b: Record<string, unknown>) =>
    call<{ category: AdminCategory }>(`/categories/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteCategory: (id: string) =>
    call<{ ok: true }>(`/categories/${encodeURIComponent(id)}`, { method: "DELETE" }),

  orders: (p: { q?: string; status?: string; page?: number; limit?: number } = {}) =>
    call<Paged<AdminOrder>>(`/orders${qs(p)}`),
  order: (id: string) => call<{ order: AdminOrder } | { item: AdminOrder }>(`/orders/${encodeURIComponent(id)}`),
  updateOrderStatus: (id: string, status: string) =>
    call<{ order: AdminOrder }>(`/orders/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),

  customers: (p: { q?: string; page?: number; limit?: number } = {}) =>
    call<Paged<AdminCustomer>>(`/customers${qs(p)}`),
  customer: (id: string) =>
    call<{ customer: AdminCustomer; orders: AdminOrder[] }>(`/customers/${encodeURIComponent(id)}`),

  inventory: (q?: string) => call<{ items: AdminProduct[] }>(`/inventory${qs({ q })}`),
  updateStock: (id: string, stock: number) =>
    call<{ ok: true }>(`/inventory/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ stock }) }),

  coupons: () => call<{ items: AdminCoupon[] }>("/coupons"),
  createCoupon: (b: Record<string, unknown>) =>
    call<{ coupon: AdminCoupon }>("/coupons", { method: "POST", body: JSON.stringify(b) }),
  updateCoupon: (id: string, b: Record<string, unknown>) =>
    call<{ coupon: AdminCoupon }>(`/coupons/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteCoupon: (id: string) =>
    call<{ ok: true }>(`/coupons/${encodeURIComponent(id)}`, { method: "DELETE" }),

  reviews: (status?: string) => call<{ items: AdminReview[] }>(`/reviews${qs({ status })}`),
  updateReview: (id: string, status: string) =>
    call<{ ok: true }>(`/reviews/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  deleteReview: (id: string) =>
    call<{ ok: true }>(`/reviews/${encodeURIComponent(id)}`, { method: "DELETE" }),

  blog: () => call<{ items: AdminBlogPost[] }>("/blog"),
  blogPost: (id: string) => call<{ post: AdminBlogPost } | { item: AdminBlogPost } | AdminBlogPost>(`/blog/${encodeURIComponent(id)}`),
  createBlog: (b: Record<string, unknown>) =>
    call<{ post: AdminBlogPost }>("/blog", { method: "POST", body: JSON.stringify(b) }),
  updateBlog: (id: string, b: Record<string, unknown>) =>
    call<{ post: AdminBlogPost }>(`/blog/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteBlog: (id: string) =>
    call<{ ok: true }>(`/blog/${encodeURIComponent(id)}`, { method: "DELETE" }),

  media: () => call<{ items: AdminMedia[] }>("/media"),
  createMedia: (b: Record<string, unknown>) =>
    call<{ media: AdminMedia }>("/media", { method: "POST", body: JSON.stringify(b) }),
  /** `cutout: true` asks the backend to remove the image background
   *  (product/hero shots); the result reports method/warning. */
  uploadMedia: (b: { name: string; kind?: string; dataUrl: string; cutout?: boolean }) =>
    call<UploadResult>("/media/upload", { method: "POST", body: JSON.stringify(b) }),
  deleteMedia: (id: string) =>
    call<{ ok: true }>(`/media/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* Backend canonical hero routes: /api/admin/hero-slides[/:id],
   * reorder is PUT { ids: [...] } in display order. */
  heroSlides: () =>
    call<{ items?: HeroSlide[]; slides?: HeroSlide[] }>("/hero-slides"),
  createHero: (b: Record<string, unknown>) =>
    call<{ item?: HeroSlide; slide?: HeroSlide }>("/hero-slides", { method: "POST", body: JSON.stringify(heroBodyCanonical(b)) }),
  updateHero: (id: string, b: Record<string, unknown>) =>
    call<{ item?: HeroSlide; slide?: HeroSlide }>(`/hero-slides/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(heroBodyCanonical(b)) }),
  deleteHero: (id: string) =>
    call<{ ok: true }>(`/hero-slides/${encodeURIComponent(id)}`, { method: "DELETE" }),
  reorderHero: (order: string[]) =>
    call<{ ok: true; items?: HeroSlide[] }>("/hero-slides/reorder", {
      method: "PUT",
      body: JSON.stringify({ ids: order }),
    }),

  /** All homepage content blocks. Backend: { items: [{key, value, ...}] }
   *  with canonical values; values are translated to the Content
   *  screen shape here (see CMS contract adapter above). Other
   *  response shapes are still read tolerantly. */
  content: async (): Promise<Record<string, unknown>> => {
    const raw = await call<Record<string, unknown>>("/content");
    if (Array.isArray(raw.items)) {
      return {
        ...raw,
        items: raw.items.map((entry) => {
          const r = asRec(entry);
          return typeof r.key === "string"
            ? { ...r, value: contentToAdmin(r.key, r.value) }
            : entry;
        }),
      };
    }
    const nestedKey = ["content", "values", "items"].find(
      (k) => raw[k] !== null && typeof raw[k] === "object" && !Array.isArray(raw[k]),
    );
    if (nestedKey) {
      const nested = asRec(raw[nestedKey]);
      return {
        ...raw,
        [nestedKey]: Object.fromEntries(
          Object.entries(nested).map(([k, v]) => [k, contentToAdmin(k, v)]),
        ),
      };
    }
    return Object.fromEntries(
      Object.entries(raw).map(([k, v]) => [k, contentToAdmin(k, v)]),
    );
  },
  contentKey: async (key: string) => {
    const raw = await call<{ key?: string; value?: ContentValue } | ContentValue>(
      `/content/${encodeURIComponent(key)}`,
    );
    const r = asRec(raw);
    if ("value" in r) return { ...r, value: contentToAdmin(key, r.value) };
    return contentToAdmin(key, raw);
  },
  saveContent: async (key: string, value: ContentValue) => {
    const canonical = contentToCanonical(key, value);
    const raw = await call<{ key?: string; value?: ContentValue }>(
      `/content/${encodeURIComponent(key)}`,
      { method: "PUT", body: JSON.stringify({ value: canonical }) },
    );
    // Cache what the backend stored, hand the screen its own shape back.
    const stored = raw && typeof raw === "object" && "value" in raw ? raw.value : canonical;
    return { ...asRec(raw), key, value: contentToAdmin(key, stored) };
  },

  newsletter: (p: { q?: string; page?: number; limit?: number } = {}) =>
    call<Paged<NewsletterItem>>(`/newsletter${qs(p)}`),
  deleteNewsletter: (id: string) =>
    call<{ ok: true }>(`/newsletter/${encodeURIComponent(id)}`, { method: "DELETE" }),
  newsletterExportUrl: `${ADMIN_BASE}/newsletter/export.csv`,
  newsletterCampaigns: () =>
    call<{ items: NewsletterCampaign[]; smtpConfigured?: boolean }>("/newsletter/campaigns"),
  sendNewsletterCampaign: (b: { subject: string; body: string; testEmail?: string }) =>
    call<CampaignResult>("/newsletter/campaign", { method: "POST", body: JSON.stringify(b) }),

  settings: (group: string) => call<{ values: SettingsValues }>(`/settings/${encodeURIComponent(group)}`),
  saveSettings: (group: string, values: SettingsValues) =>
    call<{ values: SettingsValues }>(`/settings/${encodeURIComponent(group)}`, { method: "PUT", body: JSON.stringify({ values }) }),

  roles: () => call<{ items: AdminRoleUser[] }>("/roles"),
  createRole: (b: Record<string, unknown>) =>
    call<{ user: AdminRoleUser }>("/roles", { method: "POST", body: JSON.stringify(b) }),
  updateRole: (id: string, b: Record<string, unknown>) =>
    call<{ user: AdminRoleUser }>(`/roles/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteRole: (id: string) =>
    call<{ ok: true }>(`/roles/${encodeURIComponent(id)}`, { method: "DELETE" }),

  notifications: () => call<{ items: AdminNotification[]; unread: number }>("/notifications"),
  notificationsUnread: () => call<{ unread: number }>("/notifications/unread"),
  readAllNotifications: () =>
    call<{ ok: true }>("/notifications/read-all", { method: "POST", body: JSON.stringify({}) }),
  readNotification: (id: string) =>
    call<{ ok: true }>(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST", body: JSON.stringify({}) }),

  audit: (page = 1) => call<Paged<AuditItem>>(`/audit${qs({ page })}`),
};

/** SSE stream for real-time admin notifications (cookie auth via withCredentials). */
export const NOTIFICATIONS_STREAM_URL = `${ADMIN_BASE}/notifications/stream`;

export interface LiveNotificationEvent {
  notification: AdminNotification;
  unread?: number;
  order?: { id: string; orderCode: string; customerName: string; total: number };
}

/** Where a notification click should go: stored link first, then kind-based
 *  fallback (old rows have no link — order code is parsed from the title). */
export function notificationHref(n: AdminNotification): string {
  if (n.link && n.link.startsWith("/admin")) return n.link;
  const text = `${n.title} ${n.body ?? ""}`;
  const kind = (n.kind ?? "").toLowerCase();
  if (kind === "return" || kind === "returns" || kind === "exchange" ||
      /\b(return|exchange) request\b/i.test(text)) return "/admin/returns?status=pending";
  switch (kind) {
    case "order": {
      const code = text.match(/#?\s*(FAB[-\w]*\d[\w-]*)/i)?.[1];
      return code ? `/admin/orders/${encodeURIComponent(code.toUpperCase())}` : "/admin/orders";
    }
    case "stock": return "/admin/inventory";
    case "review": return "/admin/reviews";
    case "customer": return "/admin/customers";
    case "coupon": return "/admin/coupons";
    case "blog": return "/admin/blog";
    case "media": return "/admin/media";
    case "newsletter": return "/admin/newsletter";
    case "hero": case "slide": return "/admin/hero";
    case "content": case "homepage": return "/admin/content";
    case "product": return "/admin/products";
    case "category": return "/admin/categories";
    case "role": case "admin": return "/admin/roles";
    case "settings": case "system": return "/admin/settings/store";
    default: return "/admin/notifications";
  }
}

/* ---------- formatting helpers ---------- */
export function formatDate(v?: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
export function formatDateTime(v?: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return `${formatDate(v)}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}
export const titleCase = (s?: string | null): string =>
  !s ? "—" : s.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export function statusPillClass(status?: string | null): string {
  const s = (status ?? "").toLowerCase();
  if (["delivered", "approved", "active", "published", "visible", "subscribed", "in stock", "paid", "read", "sent", "refunded", "exchanged", "received"].includes(s)) return "adm-pill adm-pill-green";
  if (["pending", "low", "low stock", "paused", "draft", "invited", "unread", "queued", "sending", "partial"].includes(s)) return "adm-pill adm-pill-yellow";
  if (["cancelled", "canceled", "hidden", "out", "out of stock", "failed", "rejected"].includes(s)) return "adm-pill adm-pill-red";
  if (["confirmed", "shipped", "packed", "processing"].includes(s)) return "adm-pill adm-pill-blue";
  return "adm-pill";
}

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function normalizeSizes(sizes?: string[] | string): string[] {
  if (Array.isArray(sizes)) return sizes;
  if (typeof sizes === "string" && sizes.trim()) {
    try {
      const parsed = JSON.parse(sizes) as unknown;
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch { /* fall through */ }
    return sizes.split(/[,\s]+/).filter(Boolean);
  }
  return ["S", "M", "L", "XL"];
}
