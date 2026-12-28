"use client";

import NextImage from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense, useCallback, useEffect, useMemo, useRef, useState,
  type FormEvent, type ReactNode,
} from "react";
import { authApi, cacheUser, clearCachedUser, type AuthUser } from "../../lib/auth";
import { PRODUCTS } from "../../lib/catalog";
import { POSTS } from "../../lib/blog";
import {
  adminApi, downloadCsv, errMsg, formatDate, formatDateTime, formatTaka,
  isBackendOff, isNetworkError, normalizeSizes, NOTIFICATIONS_STREAM_URL, notificationHref, statusPillClass, titleCase,
  type AdminBlogPost, type AdminCategory, type AdminCoupon, type AdminCustomer,
  type ContentValue, type HeroSlide,
  type AdminMedia, type AdminNotification, type AdminOrder, type AdminProduct,
  type AdminReturn, type AdminReview, type AdminRoleUser, type AdminVariant,
  type AuditItem, type NewsletterCampaign, type NewsletterItem,
  type LiveNotificationEvent, type SettingsValues, type StatsResponse,
} from "../../lib/admin";

/* ================= shared context ================= */
interface Toast { id: number; msg: string; kind: "ok" | "err" | "info" }
interface ConfirmReq { title: string; body: string; actionLabel: string; onConfirm: () => void }
interface Ctx {
  user: AuthUser;
  adminRole: string;
  toast: (msg: string, kind?: Toast["kind"]) => void;
  confirm: (req: ConfirmReq) => void;
  go: (href: string) => void;
  /** Notifications pushed live over SSE this session, newest first. */
  liveNotifications: AdminNotification[];
  /** Increments on every live notification — screens depend on it to refresh. */
  liveTick: number;
  markLiveRead: () => void;
  /** Mark one notification read (backend + live list + bell badge). */
  markOneRead: (id: string) => void;
}
type ScreenProps = { ctx: Ctx; id?: string };

const NAV: { sec: string; items: { label: string; href: string; screens: string[] }[] }[] = [
  { sec: "MAIN", items: [
    { label: "Dashboard", href: "/admin", screens: ["dashboard"] },
    { label: "Products", href: "/admin/products", screens: ["products", "product-new", "product-edit"] },
    { label: "Categories", href: "/admin/categories", screens: ["categories"] },
    { label: "Orders", href: "/admin/orders", screens: ["orders", "order-details"] },
    { label: "Returns", href: "/admin/returns", screens: ["returns", "return-details"] },
    { label: "Customers", href: "/admin/customers", screens: ["customers", "customer-details"] },
    { label: "Inventory", href: "/admin/inventory", screens: ["inventory"] },
  ]},
  { sec: "MARKETING", items: [
    { label: "Hero", href: "/admin/hero", screens: ["hero"] },
    { label: "Content", href: "/admin/content", screens: ["content"] },
    { label: "Coupons", href: "/admin/coupons", screens: ["coupons"] },
    { label: "Reviews", href: "/admin/reviews", screens: ["reviews"] },
    { label: "Blog", href: "/admin/blog", screens: ["blog", "blog-new", "blog-edit"] },
    { label: "Media", href: "/admin/media", screens: ["media"] },
    { label: "Newsletter", href: "/admin/newsletter", screens: ["newsletter"] },
  ]},
  { sec: "SYSTEM", items: [
    { label: "Reports", href: "/admin/reports", screens: ["reports"] },
    { label: "Delivery", href: "/admin/settings/delivery", screens: ["settings-delivery"] },
    { label: "Payments", href: "/admin/settings/payment", screens: ["settings-payment"] },
    { label: "Store Settings", href: "/admin/settings/store", screens: ["settings-store"] },
    { label: "Roles & Admins", href: "/admin/roles", screens: ["roles"] },
    { label: "Notifications", href: "/admin/notifications", screens: ["notifications"] },
    { label: "Audit Log", href: "/admin/audit", screens: ["audit"] },
  ]},
];
const BOTTOM_NAV = [
  { label: "Home", href: "/admin", screens: ["dashboard"] },
  { label: "Orders", href: "/admin/orders", screens: ["orders", "order-details"] },
  { label: "Products", href: "/admin/products", screens: ["products", "product-new", "product-edit"] },
  { label: "Customers", href: "/admin/customers", screens: ["customers", "customer-details"] },
  { label: "More", href: "/admin/notifications", screens: ["notifications"] },
];
const ORDER_STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
const PRODUCT_CATS = ["Tops", "Layers", "Bottoms", "Accessories"];
const OFFLINE_MSG = "Backend offline — preview data, changes are disabled";

/* ================= small components ================= */
function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="adm-head">
      <div>
        <h1 className="adm-h1">{title}</h1>
        {sub ? <div className="adm-sub">{sub}</div> : null}
      </div>
      {children ? <div className="adm-head-actions">{children}</div> : null}
    </div>
  );
}
function Pill({ value }: { value?: string | null }) {
  return <span className={statusPillClass(value)}>{titleCase(value)}</span>;
}
function Loading() { return <div className="adm-panel adm-loading">Loading…</div>; }
function EmptyState({ title, sub, action }: { title: string; sub: string; action?: ReactNode }) {
  return (
    <div className="adm-panel adm-empty">
      <div className="adm-empty-icon">○</div>
      <div className="adm-empty-title">{title}</div>
      <div className="adm-sub">{sub}</div>
      {action ? <><div className="adm-spacer" />{action}</> : null}
    </div>
  );
}
function ErrorPanel({ msg, onRetry }: { msg: string; onRetry: () => void }) {
  return (
    <div className="adm-panel adm-empty">
      <div className="adm-empty-icon">!</div>
      <div className="adm-empty-title">Something went wrong</div>
      <div className="adm-sub">{msg}</div>
      <div className="adm-spacer" />
      <button type="button" className="adm-btn" onClick={onRetry}>Try again</button>
    </div>
  );
}
function OfflineBanner() { return <div className="adm-banner">{OFFLINE_MSG}</div>; }
function Tabs({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="adm-tabs" role="tablist">
      {options.map((o) => (
        <button key={o} type="button" role="tab" aria-selected={value === o}
          className={`adm-tab${value === o ? " adm-on" : ""}`} onClick={() => onChange(o)}>
          {titleCase(o)}
        </button>
      ))}
    </div>
  );
}
function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      className={`adm-sw${on ? " adm-on" : ""}`} onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}
function Pagination({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="adm-pagination">
      <span>{total} total · Page {page} of {pages}</span>
      <button type="button" className="adm-btn2" disabled={page <= 1} onClick={() => onPage(page - 1)}>Prev</button>
      <button type="button" className="adm-btn2" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}
function DataTable({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="adm-panel">
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}
function Thumb({ img, name, colour }: { img?: string; name: string; colour?: string }) {
  if (img && (img.startsWith("/") || img.startsWith("https://"))) {
    return <NextImage className="adm-thumb" src={img} alt="" width={84} height={84} loading="lazy" />;
  }
  if (img) return <img className="adm-thumb" src={img} alt="" loading="lazy" decoding="async" />;
  return <span className="adm-thumb" style={{ background: colour || "#171544" }}>{(name || "?").charAt(0)}</span>;
}
/** next/image where the host is safe (local / HTTPS, per next.config), lazy <img> otherwise (data:, http:). */
function AdminImg({ src, alt, className, width, height }: {
  src: string; alt: string; className?: string; width: number; height: number;
}) {
  if (src.startsWith("/") || src.startsWith("https://")) {
    return <NextImage className={className} src={src} alt={alt} width={width} height={height} loading="lazy" />;
  }
  return <img className={className} src={src} alt={alt} loading="lazy" decoding="async" />;
}
function Chart({ data }: { data: number[] }) {
  const max = Math.max(...data, 1);
  return (
    <div className="adm-chart" aria-label="Sales chart">
      {data.map((v, i) => (
        <div key={i} title={formatTaka(v)} className={`adm-col${v === max && v > 0 ? " adm-hot" : ""}`}
          style={{ height: `${Math.max(4, Math.round((v / max) * 170))}px` }} />
      ))}
    </div>
  );
}
function StatCard({ label, value, note, down, href }: {
  label: string; value: string; note?: string; down?: boolean; href?: string;
}) {
  const body = (
    <>
      <div className="adm-lab">{label}</div>
      <div className="adm-num">{value}</div>
      {note ? <div className={down ? "adm-dn" : "adm-up"}>{note}</div> : null}
    </>
  );
  return href
    ? <Link href={href} className="adm-card adm-card-link">{body}</Link>
    : <div className="adm-card">{body}</div>;
}

/** Fetch hook: returns loading / error / data + reload. */
function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let alive = true;
    setLoading(true);
    fnRef.current()
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e) => { if (alive) setError(e); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: useCallback(() => setTick((t) => t + 1), []) };
}

/** Client-side compression: max 1600px, WebP q0.82 via canvas. */
function compressImageFile(file: File): Promise<{ dataUrl: string; kb: number; originalKb: number }> {
  const originalKb = Math.round(file.size / 1024);
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) { reject(new Error("Canvas is not available in this browser.")); return; }
      ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/webp", 0.82);
      resolve({ dataUrl, kb: Math.round((dataUrl.length * 3) / 4 / 1024), originalKb });
    };
    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error("That file is not a readable image.")); };
    img.src = objectUrl;
  });
}

/* ================= image upload with auto cutout ================= */
interface UploadOutcome {
  url: string;
  /** Compressed image as sent — the "before" side of the preview. */
  beforeUrl: string;
  cutoutRequested: boolean;
  cutoutApplied: boolean | null;
  method: string | null;
  warning: string | null;
}
/** Product and hero shots get background removal unless told otherwise. */
const cutoutDefaultFor = (kind: string): boolean =>
  /product|hero/i.test(kind);

/** Compress in the browser, then upload via backend (sharp + Supabase
 *  Storage). `cutout` asks the backend to remove the background; the
 *  outcome carries the reported method/warning for the before/after UI. */
async function uploadImageDetailed(
  file: File, kind: string, toast: (msg: string, kind?: "ok" | "err" | "info") => void,
  opts?: { cutout?: boolean },
): Promise<UploadOutcome | null> {
  const cutout = opts?.cutout ?? cutoutDefaultFor(kind);
  try {
    toast(cutout ? "Uploading and removing background…" : "Compressing and uploading image…", "info");
    const { dataUrl } = await compressImageFile(file);
    const r = await adminApi.uploadMedia({ name: file.name, kind, dataUrl, cutout });
    const nested = typeof r.cutout === "object" && r.cutout !== null ? r.cutout : null;
    const method = nested?.method ?? r.cutoutMethod ?? r.method ?? null;
    const warning = nested?.warning ?? r.cutoutWarning ?? r.warning ?? null;
    const applied = nested?.applied ?? (typeof r.cutout === "boolean" ? r.cutout : method ? true : null);
    if (warning) toast(warning, "err");
    else if (cutout && applied) toast(`Background removed${method ? ` (${method})` : ""} · ${r.originalKb} KB → ${r.sizeKb} KB WebP`, "ok");
    else if (cutout && applied === null) toast("Image uploaded — backend did not report a cutout result, check the preview", "info");
    else toast(`Image uploaded to Supabase (${r.originalKb} KB → ${r.sizeKb} KB WebP)`, "ok");
    return { url: r.url, beforeUrl: dataUrl, cutoutRequested: cutout, cutoutApplied: applied, method, warning };
  } catch (e) {
    toast(errMsg(e), "err");
    return null;
  }
}

/** Reusable image field: auto-cutout toggle (on by default for product/hero),
 *  upload box, URL fallback, and a before/after preview with the cutout
 *  method or warning the backend reported. */
function ImageUploadField({ label, value, onChange, kind, toast, disabled, defaultCutout, compact, onUploaded }: {
  label: string; value: string; onChange: (url: string) => void; kind: string;
  toast: Ctx["toast"]; disabled?: boolean; defaultCutout?: boolean; compact?: boolean;
  onUploaded?: () => void;
}) {
  const [cutout, setCutout] = useState(defaultCutout ?? cutoutDefaultFor(kind));
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<UploadOutcome | null>(null);
  const inputId = useRef(`img-${Math.random().toString(36).slice(2, 9)}`).current;

  const onFile = async (file: File | undefined) => {
    if (!file || disabled) return;
    setBusy(true);
    const r = await uploadImageDetailed(file, kind, toast, { cutout });
    setBusy(false);
    if (r) { setOutcome(r); onChange(r.url); onUploaded?.(); }
  };

  return (
    <div className="adm-img-field">
      <span className="adm-flab">{label}</span>
      <div className="adm-list-row adm-cutout-row">
        <span>
          Auto cutout <span className="adm-mut">(remove background)</span>
          <span className="adm-panel-sub adm-cutout-hint">
            {cutout ? "On — best for product / hero shots on a plain background." : "Off — image is uploaded as-is (compressed WebP)."}
          </span>
        </span>
        <Switch label={`Auto cutout for ${label}`} on={cutout} disabled={disabled || busy} onChange={setCutout} />
      </div>
      <label className="adm-upload-box adm-upload-wide" htmlFor={inputId}
        style={compact ? { height: 110 } : undefined}>
        {value
          ? <img src={value} alt={`${label} preview`} loading="lazy" decoding="async" />
          : busy ? "Uploading…" : `Upload ${label.toLowerCase()}`}
        <input id={inputId} type="file" accept="image/*" hidden disabled={disabled || busy}
          onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <input className="adm-inp" style={{ marginTop: 10 }}
        value={value.startsWith("data:") ? "" : value} disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder="…or paste an image URL" aria-label={`${label} URL`} />
      {outcome ? (
        <div className="adm-before-after" aria-label="Upload before and after">
          <figure>
            <img src={outcome.beforeUrl} alt="Before upload processing" loading="lazy" decoding="async" />
            <figcaption>Before</figcaption>
          </figure>
          <figure>
            <img className="adm-after-img" src={outcome.url} alt="After upload processing" loading="lazy" decoding="async" />
            <figcaption>After</figcaption>
          </figure>
          <div className="adm-cutout-meta">
            {outcome.cutoutRequested ? (
              outcome.cutoutApplied
                ? <span className="adm-pill adm-pill-green">Cutout applied{outcome.method ? ` · ${outcome.method}` : ""}</span>
                : outcome.cutoutApplied === false
                  ? <span className="adm-pill adm-pill-yellow">Cutout not applied{outcome.method ? ` · ${outcome.method}` : ""}</span>
                  : <span className="adm-pill adm-pill-yellow">Cutout requested — no method reported by backend</span>
            ) : <span className="adm-pill">Cutout off</span>}
            {outcome.warning ? <div className="adm-cutout-warning" role="alert">{outcome.warning}</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}


/* ================= shell ================= */
function Shell({ ctx, screen, unread, soundOn, onToggleSound, onMarkAllRead, children }: {
  ctx: Ctx; screen: string; unread: number;
  soundOn: boolean; onToggleSound: () => void;
  onMarkAllRead: () => Promise<void>; children: ReactNode;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifItems, setNotifItems] = useState<AdminNotification[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  // Bell dropdown: fetch recent notifications when opened; live SSE alerts
  // prepend instantly (deduped), same as the notifications page.
  const openNotif = () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (!next) return;
    setNotifLoading(true);
    adminApi.notifications()
      .then((r) => setNotifItems(r.items.slice(0, 8)))
      .catch(() => setNotifItems([]))
      .finally(() => setNotifLoading(false));
  };
  useEffect(() => {
    if (!notifOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setNotifOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [notifOpen]);
  const fetchedIds = new Set(notifItems.map((n) => n.id));
  const dropdownItems: AdminNotification[] = [
    ...ctx.liveNotifications.filter((n) => !fetchedIds.has(n.id)),
    ...notifItems,
  ].slice(0, 8);
  const markAllFromDropdown = async () => {
    setMarkingRead(true);
    try {
      await onMarkAllRead();
      setNotifItems((list) => list.map((n) => ({ ...n, read: true })));
    } catch (e) { ctx.toast(errMsg(e), "err"); }
    finally { setMarkingRead(false); }
  };
  const initial = (ctx.user.name || "A").charAt(0).toUpperCase();
  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    if (!term) return;
    if (term.startsWith("#") || /^fbk/i.test(term)) router.push(`/admin/orders?q=${encodeURIComponent(term.replace(/^#/, ""))}`);
    else router.push(`/admin/products?q=${encodeURIComponent(term)}`);
  };
  const signOut = async () => {
    try { await authApi.logout(); } catch { /* still leave */ }
    clearCachedUser();
    router.push("/admin/login");
  };
  return (
    <div className="adm-shell">
      <aside className="adm-side">
        <Link href="/admin" className="adm-logo-link" aria-label="Fabriklo admin dashboard">
          <NextImage className="adm-logo" src="/brand/fabriklo-logo.png" alt="Fabriklo" width={180} height={52} priority />
        </Link>
        <div className="adm-panel-label">ADMIN PANEL</div>
        <nav className="adm-nav" aria-label="Admin">
          {NAV.map((group) => (
            <div key={group.sec} style={{ display: "contents" }}>
              <div className="adm-nav-sec">{group.sec}</div>
              {group.items.map((item) => (
                <Link key={item.href} href={item.href}
                  className={`adm-nav-item${item.screens.includes(screen) ? " adm-on" : ""}`}>
                  {item.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="adm-side-user">
          <Link href="/admin/profile" className="adm-side-user-row">
            <span className="adm-av">{initial}</span>
            <span>
              <span className="adm-side-user-name">{ctx.user.name}</span>
              <br />
              <span className="adm-side-user-role">{ctx.adminRole}</span>
            </span>
          </Link>
          <button type="button" className="adm-signout" onClick={signOut}>Sign out</button>
        </div>
      </aside>
      <main className="adm-main">
        <div className="adm-top">
          <form onSubmit={submitSearch} role="search">
            <input className="adm-search" value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Search products, orders, customers…" aria-label="Search" />
          </form>
          <div className="adm-top-right">
            <button type="button" className="adm-sound-toggle" onClick={onToggleSound}
              aria-pressed={soundOn} title={soundOn ? "Order alert sound on" : "Order alert sound off"}>
              {soundOn ? "Sound on" : "Sound off"}
            </button>
            <div className="adm-notif-wrap" ref={notifRef}>
              <button type="button" className="adm-bell-btn" onClick={openNotif}
                aria-haspopup="true" aria-expanded={notifOpen}
                aria-label={`Notifications, ${unread} unread`} title="Notifications">
                <span className="adm-bell" aria-hidden="true">
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
                  {unread > 0 ? <span className="adm-bell-badge">{unread > 99 ? "99+" : unread}</span> : null}
                </span>
              </button>
              {notifOpen ? (
                <div className="adm-notif-panel" role="menu" aria-label="Recent notifications">
                  <div className="adm-notif-head">
                    <span className="adm-notif-title">Notifications</span>
                    <button type="button" className="adm-notif-mark" disabled={unread === 0 || markingRead}
                      onClick={markAllFromDropdown}>
                      {markingRead ? "Marking…" : "Mark all read"}
                    </button>
                  </div>
                  <div className="adm-notif-list">
                    {notifLoading && dropdownItems.length === 0 ? (
                      <div className="adm-notif-empty">Loading…</div>
                    ) : dropdownItems.length === 0 ? (
                      <div className="adm-notif-empty">No notifications yet. New orders will appear here.</div>
                    ) : dropdownItems.map((n) => (
                      <Link key={n.id} href={notificationHref(n)} className="adm-notif-item"
                        onClick={() => { setNotifOpen(false); if (!n.read) ctx.markOneRead(n.id);
                          setNotifItems((list) => list.map((x) => x.id === n.id ? { ...x, read: true } : x)); }}>
                        <span className={`adm-notif-dot${n.read ? " adm-notif-dot-read" : ""}`} aria-hidden="true" />
                        <span className="adm-notif-body">
                          <span className="adm-notif-item-title">{n.title}</span>
                          <span className="adm-notif-item-sub">
                            {n.body ? `${n.body} · ` : ""}{formatDateTime(n.createdAt)}
                          </span>
                        </span>
                      </Link>
                    ))}
                  </div>
                  <Link href="/admin/notifications" className="adm-notif-viewall"
                    onClick={() => setNotifOpen(false)}>
                    View all notifications
                  </Link>
                </div>
              ) : null}
            </div>
            <Link href="/admin/profile" className="adm-av" aria-label="Admin profile">{initial}</Link>
          </div>
        </div>
        {children}
      </main>
      <nav className="adm-bottomnav" aria-label="Mobile admin">
        {BOTTOM_NAV.map((item) => (
          <Link key={item.label} href={item.href} className={item.screens.includes(screen) ? "adm-on" : ""}>
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/* ================= login ================= */
function LoginScreen({ toast }: { toast: Ctx["toast"] }) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("fabriklo-admin-identifier");
      if (saved) setIdentifier(saved);
    } catch { /* ignore */ }
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!identifier.trim() || !password) { setError("Enter your phone or email and password."); return; }
    setBusy(true);
    try {
      const { user } = await authApi.login(identifier.trim(), password);
      if (user.role !== "admin") {
        try { await authApi.logout(); } catch { /* ignore */ }
        setError("This account does not have admin access.");
        return;
      }
      cacheUser(user);
      try {
        if (remember) localStorage.setItem("fabriklo-admin-identifier", identifier.trim());
        else localStorage.removeItem("fabriklo-admin-identifier");
      } catch { /* ignore */ }
      toast(`Welcome back, ${user.name.split(" ")[0]}`, "ok");
      router.push("/admin");
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-login-wrap">
      <form className="adm-login" onSubmit={submit}>
        <NextImage className="adm-login-logo" src="/brand/fabriklo-logo.png" alt="Fabriklo" width={190} height={56} priority />
        <h1 className="adm-h1">Admin sign in</h1>
        <div className="adm-login-sub">Manage the Fabriklo store securely.</div>
        {error ? <div className="adm-alert-err" role="alert">{error}</div> : null}
        <label className="adm-flab" htmlFor="adm-login-id">Phone or email</label>
        <input id="adm-login-id" className="adm-inp" value={identifier} autoComplete="username"
          onChange={(e) => setIdentifier(e.target.value)} placeholder="admin@fabriklo.com" />
        <label className="adm-flab" htmlFor="adm-login-pw">Password</label>
        <input id="adm-login-pw" className="adm-inp" type="password" value={password} autoComplete="current-password"
          onChange={(e) => setPassword(e.target.value)} placeholder="••••••••••" />
        <div className="adm-login-row">
          <label className="adm-check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember me
          </label>
          <Link href="/account" className="adm-forgot">Forgot password?</Link>
        </div>
        <button type="submit" className="adm-btn adm-btn-block" disabled={busy}>
          {busy ? "Signing in…" : "Sign in to dashboard"}
        </button>
        <div className="adm-login-foot">Protected area · Authorised staff only</div>
      </form>
    </div>
  );
}

/* ================= dashboard & reports ================= */
function exportStatsCsv(data: StatsResponse) {
  downloadCsv("fabriklo-report.csv", [
    ["Metric", "Value"],
    ["Total sales (BDT)", data.stats.totalSales],
    ["Orders", data.stats.orders],
    ["Customers", data.stats.customers],
    ["Pending orders", data.stats.pending],
    ["Low stock products", data.stats.lowStock],
    ["Pending returns", data.stats.pendingReturns ?? 0],
    ["Low-stock variants", data.stats.lowStockVariants ?? 0],
    ["Revenue (BDT)", data.reports.revenue],
    ["Average order (BDT)", data.reports.avgOrder],
    ["Conversion (%)", data.reports.conversion],
    ["Return rate (%)", data.reports.returnRate],
    [],
    ["Top product", "Units", "Revenue (BDT)"],
    ...data.topProducts.map((p) => [p.name, p.units, p.revenue]),
    [],
    ["Week", "Sales (BDT)"],
    ...data.chart.map((v, i) => [i + 1, v]),
  ]);
}

function DashboardScreen({ ctx }: ScreenProps) {
  // liveTick bumps on every real-time order alert, so recent orders/stats refresh live.
  const { data, error, loading, reload } = useLoad(() => adminApi.stats(), [ctx.liveTick]);
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <PageHead title="Dashboard" sub={`Welcome back, ${ctx.user.name.split(" ")[0]} · ${today}`}>
        <button type="button" className="adm-btn2" disabled={!data} onClick={() => data && exportStatsCsv(data)}>Export report</button>
        <Link href="/admin/products/new" className="adm-btn">+ Add product</Link>
      </PageHead>
      {loading ? <div className="adm-mt"><Loading /></div>
        : error || !data ? <div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div>
        : (
          <>
            <div className="adm-cards">
              <StatCard label="Total sales" value={formatTaka(data.stats.totalSales)} note="All time revenue" />
              <StatCard label="Orders" value={data.stats.orders.toLocaleString("en-IN")} note="Total orders placed" />
              <StatCard label="Customers" value={data.stats.customers.toLocaleString("en-IN")} note="Registered customers" />
              <StatCard label="Pending orders" value={String(data.stats.pending)} note="Needs attention" down={data.stats.pending > 0} />
              <StatCard label="Low stock" value={String(data.stats.lowStock)} note="Restock soon" down={data.stats.lowStock > 0} />
              <StatCard label="Pending returns" value={String(data.stats.pendingReturns ?? 0)}
                note={(data.stats.pendingReturns ?? 0) > 0 ? "Review requests" : "No open requests"}
                down={(data.stats.pendingReturns ?? 0) > 0} href="/admin/returns?status=pending" />
              <StatCard label="Low-stock variants" value={String(data.stats.lowStockVariants ?? 0)}
                note={(data.stats.lowStockVariants ?? 0) > 0 ? "Size-wise stock ≤ 3" : "All sizes stocked"}
                down={(data.stats.lowStockVariants ?? 0) > 0} href="/admin/inventory?lowStock=1" />
            </div>
            <div className="adm-grid2">
              <div className="adm-panel adm-grid-main">
                <div className="adm-panel-title">Sales overview</div>
                <div className="adm-panel-sub">Last 12 weeks · BDT</div>
                <Chart data={data.chart.length ? data.chart : [0]} />
              </div>
              <div className="adm-panel">
                <div className="adm-panel-title">Low stock alert</div>
                {data.lowStockProducts.length === 0
                  ? <div className="adm-sub" style={{ marginTop: 12 }}>Everything is well stocked.</div>
                  : data.lowStockProducts.map((p) => (
                    <div key={p.id} className="adm-list-row">
                      <span>{p.name}</span>
                      <b style={{ color: "#EF3F37" }}>{p.stock} left</b>
                    </div>
                  ))}
              </div>
            </div>
            {data.recentOrders.length === 0
              ? <EmptyState title="No orders yet" sub="New orders will appear here." action={<Link href="/admin/products" className="adm-btn">View products</Link>} />
              : (
                <DataTable head={["Order", "Customer", "Zone", "Total", "Status"]}>
                  {data.recentOrders.map((o) => (
                    <tr key={o.id}>
                      <td><Link href={`/admin/orders/${o.id}`} className="adm-link-btn">#{o.orderCode}</Link></td>
                      <td>{o.customerName}</td>
                      <td className="adm-mut">{titleCase(o.zone)}</td>
                      <td>{formatTaka(o.total)}</td>
                      <td><Pill value={o.status} /></td>
                    </tr>
                  ))}
                </DataTable>
              )}
          </>
        )}
    </>
  );
}

function ReportsScreen() {
  const { data, error, loading, reload } = useLoad(() => adminApi.stats(), []);
  return (
    <>
      <PageHead title="Reports & analytics" sub="Sales, products and customer insights">
        <button type="button" className="adm-btn2" disabled={!data} onClick={() => data && exportStatsCsv(data)}>Download report</button>
      </PageHead>
      {loading ? <div className="adm-mt"><Loading /></div>
        : error || !data ? <div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div>
        : (
          <>
            <div className="adm-cards">
              <StatCard label="Revenue" value={formatTaka(data.reports.revenue)} note="Total revenue" />
              <StatCard label="Avg order" value={formatTaka(Math.round(data.reports.avgOrder))} note="Per order" />
              <StatCard label="Conversion" value={`${data.reports.conversion}%`} note="Visitor to order" />
              <StatCard label="Return rate" value={`${data.reports.returnRate}%`} note="Of delivered orders" down={data.reports.returnRate > 5} />
            </div>
            <div className="adm-panel">
              <div className="adm-panel-title">Revenue — last 12 weeks</div>
              <Chart data={data.chart.length ? data.chart : [0]} />
            </div>
            {data.topProducts.length === 0
              ? <EmptyState title="No sales yet" sub="Top products will appear after the first orders." />
              : (
                <DataTable head={["Top product", "Units sold", "Revenue"]}>
                  {data.topProducts.map((p) => (
                    <tr key={p.name}><td>{p.name}</td><td>{p.units}</td><td>{formatTaka(p.revenue)}</td></tr>
                  ))}
                </DataTable>
              )}
          </>
        )}
    </>
  );
}

function StatesScreen() {
  return (
    <>
      <PageHead title="Empty & error states" sub="Reusable system states" />
      <div className="adm-grid2 adm-mt">
        <EmptyState title="No orders yet" sub="New orders will appear here."
          action={<Link href="/admin/products" className="adm-btn">View products</Link>} />
        <ErrorPanel msg="We could not load this data." onRetry={() => undefined} />
      </div>
    </>
  );
}

/* ================= offline fallback data ================= */
const FALLBACK_STOCK: Record<string, number> = {
  hoodie: 18, tee: 42, overshirt: 7, sweatshirt: 25, polo: 31, cargo: 14,
  cap: 3, denim: 4, tote: 68, sneakers: 22, knit: 9, stripe: 16,
};
function fallbackProducts(): AdminProduct[] {
  return PRODUCTS.map((p, i) => ({
    id: p.id, name: p.name, short: p.short, cat: p.cat, price: p.price,
    comparePrice: null, img: p.img, desc: p.desc, colourName: p.colourName,
    colourHex: p.colourHex, stock: FALLBACK_STOCK[p.id] ?? 10,
    featured: i < 4, published: true, sizes: ["S", "M", "L", "XL"],
    sku: `FBK-${100 + i}`,
  }));
}
function fallbackCategories(): AdminCategory[] {
  return PRODUCT_CATS.map((name, i) => ({
    id: name.toLowerCase(), name, slug: name.toLowerCase(), visible: true, sort: i,
    productCount: PRODUCTS.filter((p) => p.cat === name).length,
  }));
}
function fallbackBlog(): AdminBlogPost[] {
  return POSTS.map((p) => ({
    id: p.slug, slug: p.slug, title: p.title, category: p.cat, cover: p.img,
    content: p.body.join("\n\n"), tags: [], status: "published", createdAt: p.date,
  }));
}
function fallbackMedia(): AdminMedia[] {
  return PRODUCTS.map((p) => ({
    id: p.id, name: p.img.split("/").pop() ?? p.id, url: p.img, kind: "Products", size: "—",
  }));
}

/* ================= product variants ================= */
const VARIANT_SIZES = ["S", "M", "L", "XL"];
interface VariantDraft {
  key: string; id?: string; colour: string; size: string; sku: string;
  price: string; comparePrice: string; stock: string; active: boolean;
}
const toDraft = (v: AdminVariant): VariantDraft => ({
  key: v.id, id: v.id, colour: v.colour, size: v.size, sku: v.sku,
  price: v.price == null ? "" : String(v.price),
  comparePrice: v.comparePrice == null ? "" : String(v.comparePrice),
  stock: String(v.stock), active: v.active,
});

function VariantEditor({ ctx, productId, defaultColour, defaultSizes, offline }: {
  ctx: Ctx; productId: string; defaultColour: string; defaultSizes: string[]; offline: boolean;
}) {
  const [rows, setRows] = useState<VariantDraft[]>([]);
  const [genColours, setGenColours] = useState(defaultColour);
  const [genSizes, setGenSizes] = useState<string[]>(defaultSizes.length ? defaultSizes : VARIANT_SIZES);
  const [genStock, setGenStock] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [genBusy, setGenBusy] = useState(false);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [genError, setGenError] = useState("");

  const { data, error, loading, reload } = useLoad(async () => {
    const r = await adminApi.productVariants(productId);
    setRows(r.items.map(toDraft));
    return r.items;
  }, [productId]);

  const patchRow = (key: string, patch: Partial<VariantDraft>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const generate = async () => {
    const colours = genColours.split(",").map((c) => c.trim()).filter(Boolean);
    if (!colours.length) { setGenError("Add at least one colour (comma-separated for several)."); return; }
    if (!genSizes.length) { setGenError("Pick at least one size."); return; }
    let stockPerVariant: number | undefined;
    if (genStock.trim() !== "") {
      stockPerVariant = Number(genStock);
      if (!Number.isInteger(stockPerVariant) || stockPerVariant < 0) {
        setGenError("Stock per variant must be a whole number, 0 or more."); return;
      }
    }
    setGenError(""); setGenBusy(true);
    try {
      const r = await adminApi.generateVariants(productId, { colours, sizes: genSizes, stockPerVariant });
      ctx.toast(r.created > 0 ? `${r.created} variant${r.created === 1 ? "" : "s"} generated` : "All those variants already exist", "ok");
      setRows(r.items.map(toDraft));
      reload();
    } catch (e) { setGenError(errMsg(e)); ctx.toast(errMsg(e), "err"); }
    finally { setGenBusy(false); }
  };

  const addRow = () => setRows((list) => [...list, {
    key: `new-${Date.now()}-${list.length}`, colour: defaultColour, size: "M", sku: "",
    price: "", comparePrice: "", stock: "0", active: true,
  }]);

  const saveRow = async (row: VariantDraft) => {
    const stock = Number(row.stock);
    const price = row.price.trim() === "" ? null : Number(row.price);
    const comparePrice = row.comparePrice.trim() === "" ? null : Number(row.comparePrice);
    let err = "";
    if (!row.colour.trim()) err = "Colour is required.";
    else if (!VARIANT_SIZES.includes(row.size)) err = "Size must be S, M, L or XL.";
    else if (row.stock.trim() === "" || !Number.isInteger(stock) || stock < 0) err = "Stock must be a whole number, 0 or more.";
    else if (price !== null && (Number.isNaN(price) || price < 0)) err = "Price must be 0 or more, or empty to inherit the product price.";
    else if (comparePrice !== null && (Number.isNaN(comparePrice) || comparePrice < 0)) err = "Compare price must be 0 or more, or empty to inherit.";
    else if (row.id && !row.sku.trim()) err = "SKU cannot be empty.";
    setRowErrors((m) => ({ ...m, [row.key]: err }));
    if (err) return;
    setBusyKey(row.key);
    const body = {
      colour: row.colour.trim(), size: row.size,
      ...(row.sku.trim() ? { sku: row.sku.trim().toUpperCase() } : {}),
      price, comparePrice, stock, active: row.active,
    };
    try {
      if (row.id) await adminApi.updateVariant(row.id, body);
      else await adminApi.createVariant(productId, body);
      ctx.toast(`Variant ${row.colour.trim()} / ${row.size} saved`, "ok");
      reload();
    } catch (e) {
      setRowErrors((m) => ({ ...m, [row.key]: errMsg(e) }));
      ctx.toast(errMsg(e), "err");
    } finally { setBusyKey(""); }
  };

  const removeRow = (row: VariantDraft) => {
    if (!row.id) { setRows((list) => list.filter((r) => r.key !== row.key)); return; }
    ctx.confirm({
      title: "Delete variant?",
      body: `${row.colour} / ${row.size} (${row.sku}) will be deleted. Variants with orders cannot be deleted — deactivate those instead.`,
      actionLabel: "Delete",
      onConfirm: async () => {
        try { await adminApi.deleteVariant(row.id as string); ctx.toast("Variant deleted", "ok"); reload(); }
        catch (e) { ctx.toast(errMsg(e), "err"); }
      },
    });
  };

  return (
    <div className="adm-panel adm-mt">
      <div className="adm-head">
        <div>
          <div className="adm-panel-title">Variants — colour × size</div>
          <div className="adm-panel-sub">Size-wise stock and pricing. Empty price inherits the product price.</div>
        </div>
        <button type="button" className="adm-btn2" disabled={offline} onClick={addRow}>+ Add variant</button>
      </div>
      <div className="adm-variant-gen">
        <div>
          <label className="adm-flab" htmlFor="vg-colours">Generate colours (comma-separated)</label>
          <input id="vg-colours" className="adm-inp" value={genColours} disabled={offline}
            onChange={(e) => setGenColours(e.target.value)} placeholder="Midnight Navy, Signal Red" />
        </div>
        <div>
          <span className="adm-flab">Sizes</span>
          <div className="adm-size-row">
            {VARIANT_SIZES.map((s) => (
              <button key={s} type="button" aria-pressed={genSizes.includes(s)} disabled={offline}
                className={`adm-tab${genSizes.includes(s) ? " adm-on" : ""}`}
                onClick={() => setGenSizes(genSizes.includes(s) ? genSizes.filter((x) => x !== s) : [...genSizes, s])}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="adm-flab" htmlFor="vg-stock">Stock per variant</label>
          <input id="vg-stock" className="adm-inp" inputMode="numeric" value={genStock} disabled={offline}
            onChange={(e) => setGenStock(e.target.value)} placeholder="Split product stock" />
        </div>
        <button type="button" className="adm-btn" disabled={offline || genBusy} onClick={generate}>
          {genBusy ? "Generating…" : "Generate variants"}
        </button>
      </div>
      {genError ? <div className="adm-field-err" role="alert">{genError}</div> : null}
      {loading && !data ? <Loading />
        : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
        : rows.length === 0 ? (
          <div className="adm-sub" style={{ padding: "10px 0 4px" }}>
            No variants yet — generate colour × size combinations above, or add one manually.
          </div>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table adm-variant-table">
              <thead><tr>
                <th>Colour</th><th>Size</th><th>SKU</th><th>Price (BDT)</th>
                <th>Compare</th><th>Stock</th><th>Active</th><th>Action</th>
              </tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td><input className="adm-inp adm-inp-sm" value={row.colour} disabled={offline}
                      aria-label="Variant colour" onChange={(e) => patchRow(row.key, { colour: e.target.value })} /></td>
                    <td>
                      <select className="adm-inp adm-inp-sm" value={row.size} disabled={offline} aria-label="Variant size"
                        onChange={(e) => patchRow(row.key, { size: e.target.value })}>
                        {VARIANT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                    <td><input className="adm-inp adm-inp-sm" value={row.sku} disabled={offline}
                      placeholder="Auto" aria-label="Variant SKU"
                      onChange={(e) => patchRow(row.key, { sku: e.target.value })} /></td>
                    <td><input className="adm-inp adm-inp-sm" inputMode="numeric" value={row.price} disabled={offline}
                      placeholder="Inherit" aria-label="Variant price"
                      onChange={(e) => patchRow(row.key, { price: e.target.value })} /></td>
                    <td><input className="adm-inp adm-inp-sm" inputMode="numeric" value={row.comparePrice} disabled={offline}
                      placeholder="Inherit" aria-label="Variant compare price"
                      onChange={(e) => patchRow(row.key, { comparePrice: e.target.value })} /></td>
                    <td><input className="adm-inp adm-inp-sm" inputMode="numeric" value={row.stock} disabled={offline}
                      aria-label="Variant stock" onChange={(e) => patchRow(row.key, { stock: e.target.value })} /></td>
                    <td><Switch label={`${row.colour} ${row.size} active`} on={row.active} disabled={offline}
                      onChange={(v) => patchRow(row.key, { active: v })} /></td>
                    <td>
                      <span className="adm-row-actions">
                        <button type="button" className="adm-link-btn" disabled={offline || busyKey === row.key}
                          onClick={() => saveRow(row)}>{busyKey === row.key ? "Saving…" : "Save"}</button>
                        <button type="button" className="adm-link-btn adm-danger" disabled={offline}
                          onClick={() => removeRow(row)}>Delete</button>
                      </span>
                      {rowErrors[row.key] ? <div className="adm-field-err adm-row-err" role="alert">{rowErrors[row.key]}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}

/* ================= products ================= */
function ProductsScreen({ ctx }: ScreenProps) {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [cat, setCat] = useState("All");
  const [page, setPage] = useState(1);
  const [offline, setOffline] = useState(false);
  const [fallback, setFallback] = useState<AdminProduct[] | null>(null);

  const { data, error, loading, reload } = useLoad(async () => {
    try {
      const res = await adminApi.products({ q: q || undefined, cat: cat === "All" ? undefined : cat, page, limit: 20 });
      setOffline(false); setFallback(null);
      return res;
    } catch (e) {
      if (isNetworkError(e)) { setOffline(true); setFallback(fallbackProducts()); return null; }
      throw e;
    }
  }, [q, cat, page]);

  const items = useMemo(() => {
    if (data) return data.items;
    if (fallback) return fallback.filter((p) =>
      (cat === "All" || p.cat === cat) &&
      (!q || p.name.toLowerCase().includes(q.toLowerCase())));
    return [];
  }, [data, fallback, cat, q]);

  const remove = (p: AdminProduct) => ctx.confirm({
    title: "Delete product?",
    body: `"${p.name}" will be removed from the store. This cannot be undone.`,
    actionLabel: "Delete",
    onConfirm: async () => {
      try { await adminApi.deleteProduct(p.id); ctx.toast("Product deleted", "ok"); reload(); }
      catch (e) { ctx.toast(errMsg(e), "err"); }
    },
  });

  return (
    <>
      <PageHead title="Products" sub={data ? `${data.total} products · ${PRODUCT_CATS.length} categories` : "Store catalogue"}>
        <Link href="/admin/products/new" className="adm-btn">+ Add product</Link>
      </PageHead>
      {offline ? <OfflineBanner /> : null}
      <div className="adm-toolbar">
        <input className="adm-search" value={q} placeholder="Search products…"
          onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search products" />
        <Tabs options={["All", ...PRODUCT_CATS]} value={cat} onChange={(v) => { setCat(v); setPage(1); }} />
      </div>
      {loading && !data && !fallback ? <Loading />
        : error && !fallback ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
        : items.length === 0 ? <EmptyState title="No products found" sub="Try a different search or category." />
        : (
          <>
            <DataTable head={["Product", "Category", "Price", "Stock", "Status", "Action"]}>
              {items.map((p) => (
                <tr key={p.id}>
                  <td><Thumb img={p.img} name={p.name} colour={p.colourHex} />{p.name}</td>
                  <td className="adm-mut">{p.cat}</td>
                  <td>{formatTaka(p.price)}</td>
                  <td>{p.stock}</td>
                  <td>{p.published === false
                    ? <Pill value="draft" />
                    : p.stock <= 5 ? <Pill value="low stock" /> : <Pill value="active" />}</td>
                  <td>
                    <span className="adm-row-actions">
                      <Link href={`/admin/products/${p.id}/edit`} className="adm-link-btn">Edit</Link>
                      <span className="adm-mut">·</span>
                      <button type="button" className="adm-link-btn adm-danger" disabled={offline}
                        onClick={() => remove(p)}>Delete</button>
                    </span>
                  </td>
                </tr>
              ))}
            </DataTable>
            {data ? <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} /> : null}
          </>
        )}
    </>
  );
}

function ProductFormScreen({ ctx, id }: ScreenProps) {
  const isEdit = Boolean(id);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    name: "", desc: "", cat: "Tops", colourName: "", colourHex: "#171544",
    price: "", comparePrice: "", stock: "0", img: "", sku: "",
    sizes: ["S", "M", "L", "XL"] as string[], published: true, featured: false,
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const [genOnAdd, setGenOnAdd] = useState(true);
  const [genColours, setGenColours] = useState("");
  const [genStock, setGenStock] = useState("");

  const { loading, error, reload } = useLoad(async () => {
    if (!id) return null;
    try {
      const res = await adminApi.product(id);
      const p = "product" in res ? res.product : "item" in res ? res.item : res;
      setOffline(false);
      setForm({
        name: p.name, desc: p.desc ?? "", cat: p.cat, colourName: p.colourName ?? "",
        colourHex: p.colourHex ?? "#171544", price: String(p.price),
        comparePrice: p.comparePrice ? String(p.comparePrice) : "", stock: String(p.stock ?? 0),
        img: p.img ?? "", sku: p.sku ?? "", sizes: normalizeSizes(p.sizes),
        published: p.published !== false, featured: Boolean(p.featured),
      });
      return p;
    } catch (e) {
      if (isNetworkError(e)) {
        const p = fallbackProducts().find((x) => x.id === id);
        if (p) {
          setOffline(true);
          setForm({
            name: p.name, desc: p.desc, cat: p.cat, colourName: p.colourName ?? "",
            colourHex: p.colourHex ?? "#171544", price: String(p.price), comparePrice: "",
            stock: String(p.stock), img: p.img, sku: p.sku ?? "", sizes: normalizeSizes(p.sizes),
            published: true, featured: Boolean(p.featured),
          });
          return p;
        }
      }
      throw e;
    }
  }, [id]);

  const save = async (publish: boolean) => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = "Product name is required.";
    if (!form.desc.trim()) errs.desc = "Description is required.";
    const price = Number(form.price);
    if (!form.price || Number.isNaN(price) || price <= 0) errs.price = "Price must be greater than 0.";
    const compare = form.comparePrice ? Number(form.comparePrice) : null;
    if (compare !== null && (Number.isNaN(compare) || compare < 0)) errs.comparePrice = "Compare price cannot be negative.";
    const stock = Number(form.stock);
    if (form.stock === "" || Number.isNaN(stock) || stock < 0 || !Number.isInteger(stock)) errs.stock = "Stock must be a whole number, 0 or more.";
    if (form.sizes.length === 0) errs.sizes = "Pick at least one size.";
    setErrors(errs);
    if (Object.keys(errs).length) { ctx.toast("Fix the highlighted fields", "err"); return; }
    if (offline) { ctx.toast(OFFLINE_MSG, "err"); return; }
    setBusy(true);
    const body = {
      name: form.name.trim(), desc: form.desc.trim(), cat: form.cat,
      colourName: form.colourName.trim(), colourHex: form.colourHex,
      price, comparePrice: compare, stock, img: form.img.trim(), sku: form.sku.trim() || undefined,
      sizes: form.sizes.join(","), published: publish, featured: form.featured,
      short: form.name.trim().split(" ").slice(-1)[0]?.toUpperCase(),
    };
    try {
      if (isEdit && id) {
        await adminApi.updateProduct(id, body);
      } else {
        const created = await adminApi.createProduct(body);
        const newId = created.item?.id ?? created.product?.id;
        if (genOnAdd && newId) {
          const colours = (genColours.trim() || form.colourName.trim())
            .split(",").map((c) => c.trim()).filter(Boolean);
          const perVariant = genStock.trim() === "" ? undefined : Number(genStock);
          if (!colours.length || (perVariant !== undefined && (!Number.isInteger(perVariant) || perVariant < 0))) {
            ctx.toast("Product saved, but variants need a colour and a valid stock per variant — add them below.", "err");
            ctx.go(`/admin/products/${newId}/edit`);
            return;
          }
          try {
            const r = await adminApi.generateVariants(newId, {
              colours, sizes: form.sizes, stockPerVariant: perVariant,
            });
            ctx.toast(`${r.created} variant${r.created === 1 ? "" : "s"} generated`, "ok");
          } catch (ve) {
            ctx.toast(`Product saved, variants failed: ${errMsg(ve)}`, "err");
            ctx.go(`/admin/products/${newId}/edit`);
            return;
          }
        }
      }
      ctx.toast(publish ? "Product published" : "Draft saved", "ok");
      ctx.go("/admin/products");
    } catch (e) {
      ctx.toast(errMsg(e), "err");
    } finally { setBusy(false); }
  };

  if (isEdit && loading) return <><PageHead title="Edit product" sub="Product information, pricing and stock" /><div className="adm-mt"><Loading /></div></>;
  if (isEdit && error) return <><PageHead title="Edit product" sub="Product information, pricing and stock" /><div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div></>;

  return (
    <>
      <PageHead title={isEdit ? "Edit product" : "Add product"} sub="Product information, pricing and stock">
        <button type="button" className="adm-btn2" disabled={busy || offline} onClick={() => save(false)}>Save draft</button>
        <button type="button" className="adm-btn" disabled={busy || offline} onClick={() => save(true)}>
          {busy ? "Saving…" : "Publish product"}
        </button>
      </PageHead>
      {offline ? <OfflineBanner /> : null}
      <div className="adm-grid2 adm-mt">
        <div className="adm-panel adm-grid-main">
          <div className="adm-panel-title">Basic information</div>
          <div className="adm-spacer" />
          <label className="adm-flab" htmlFor="pf-name">Product name</label>
          <input id="pf-name" className="adm-inp" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Midnight Stitch Hoodie" />
          {errors.name ? <div className="adm-field-err">{errors.name}</div> : null}
          <label className="adm-flab" htmlFor="pf-desc">Description</label>
          <textarea id="pf-desc" className="adm-inp" rows={4} value={form.desc} onChange={(e) => set("desc", e.target.value)}
            placeholder="Heavyweight fleece hoodie with tonal stitch detailing, boxy fit and kangaroo pocket." />
          {errors.desc ? <div className="adm-field-err">{errors.desc}</div> : null}
          <div className="adm-grid2">
            <div>
              <label className="adm-flab" htmlFor="pf-cat">Category</label>
              <select id="pf-cat" className="adm-inp" value={form.cat} onChange={(e) => set("cat", e.target.value)}>
                {PRODUCT_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="adm-flab" htmlFor="pf-colour">Colour</label>
              <div className="adm-colour-row">
                <input id="pf-colour" className="adm-inp" value={form.colourName}
                  onChange={(e) => set("colourName", e.target.value)} placeholder="Midnight Navy" />
                <input type="color" className="adm-colour-swatch" value={form.colourHex}
                  onChange={(e) => set("colourHex", e.target.value)} aria-label="Colour hex" />
              </div>
            </div>
          </div>
          <ImageUploadField label="Product image" kind="Products" toast={ctx.toast}
            value={form.img} onChange={(url) => set("img", url)}
            disabled={offline} defaultCutout />
          <div className="adm-sub" style={{ marginTop: 10 }}>
            Images are compressed (max 1600px WebP) and uploaded to Supabase Storage.
            Auto cutout removes the background for clean product shots.
          </div>
        </div>
        <div>
          <div className="adm-panel">
            <div className="adm-panel-title">Pricing &amp; stock</div>
            <div className="adm-spacer" />
            <label className="adm-flab" htmlFor="pf-price">Price (BDT)</label>
            <input id="pf-price" className="adm-inp" inputMode="numeric" value={form.price} onChange={(e) => set("price", e.target.value)} placeholder="2,490" />
            {errors.price ? <div className="adm-field-err">{errors.price}</div> : null}
            <label className="adm-flab" htmlFor="pf-compare">Compare price</label>
            <input id="pf-compare" className="adm-inp" inputMode="numeric" value={form.comparePrice} onChange={(e) => set("comparePrice", e.target.value)} placeholder="2,990" />
            {errors.comparePrice ? <div className="adm-field-err">{errors.comparePrice}</div> : null}
            <label className="adm-flab" htmlFor="pf-stock">Stock quantity</label>
            <input id="pf-stock" className="adm-inp" inputMode="numeric" value={form.stock} onChange={(e) => set("stock", e.target.value)} placeholder="18" />
            {errors.stock ? <div className="adm-field-err">{errors.stock}</div> : null}
            <label className="adm-flab" htmlFor="pf-sku">SKU</label>
            <input id="pf-sku" className="adm-inp" value={form.sku} onChange={(e) => set("sku", e.target.value)} placeholder="FBK-100" />
            <span className="adm-flab">Sizes</span>
            <div className="adm-size-row">
              {["S", "M", "L", "XL"].map((s) => (
                <button key={s} type="button" aria-pressed={form.sizes.includes(s)}
                  className={`adm-tab${form.sizes.includes(s) ? " adm-on" : ""}`}
                  onClick={() => set("sizes", form.sizes.includes(s) ? form.sizes.filter((x) => x !== s) : [...form.sizes, s])}>
                  {s}
                </button>
              ))}
            </div>
            {errors.sizes ? <div className="adm-field-err" style={{ marginTop: 8 }}>{errors.sizes}</div> : null}
          </div>
          <div className="adm-panel">
            <div className="adm-panel-title">Status</div>
            <div className="adm-list-row"><span>Published</span>
              <Switch label="Published" on={form.published} onChange={(v) => set("published", v)} /></div>
            <div className="adm-list-row"><span>Featured</span>
              <Switch label="Featured" on={form.featured} onChange={(v) => set("featured", v)} /></div>
          </div>
        </div>
      </div>
      {isEdit && id ? (
        <VariantEditor ctx={ctx} productId={id} defaultColour={form.colourName}
          defaultSizes={form.sizes} offline={offline} />
      ) : (
        <div className="adm-panel adm-mt">
          <div className="adm-panel-title">Variants — colour × size</div>
          <div className="adm-panel-sub">
            Generated when the product is saved, using the sizes selected above.
            You can edit SKU, price and stock per variant right after saving.
          </div>
          <div className="adm-list-row"><span>Generate variants on save</span>
            <Switch label="Generate variants on save" on={genOnAdd} onChange={setGenOnAdd} /></div>
          {genOnAdd ? (
            <div className="adm-variant-gen">
              <div>
                <label className="adm-flab" htmlFor="pf-vg-colours">Colours (comma-separated)</label>
                <input id="pf-vg-colours" className="adm-inp" value={genColours}
                  onChange={(e) => setGenColours(e.target.value)}
                  placeholder={form.colourName || "Midnight Navy, Signal Red"} />
              </div>
              <div>
                <label className="adm-flab" htmlFor="pf-vg-stock">Stock per variant</label>
                <input id="pf-vg-stock" className="adm-inp" inputMode="numeric" value={genStock}
                  onChange={(e) => setGenStock(e.target.value)} placeholder="Split product stock" />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}

/* ================= categories ================= */
function CategoriesScreen({ ctx }: ScreenProps) {
  const [offline, setOffline] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AdminCategory | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [visible, setVisible] = useState(true);
  const [sort, setSort] = useState("0");
  const [busy, setBusy] = useState(false);

  const { data, error, loading, reload } = useLoad(async () => {
    try { const r = await adminApi.categories(); setOffline(false); return r.items; }
    catch (e) { if (isNetworkError(e)) { setOffline(true); return fallbackCategories(); } throw e; }
  }, []);

  const openForm = (c?: AdminCategory) => {
    setEditing(c ?? null);
    setName(c?.name ?? ""); setSlug(c?.slug ?? ""); setVisible(c?.visible !== false);
    setSort(String(c?.sort ?? 0)); setShowForm(true);
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { ctx.toast("Category name is required", "err"); return; }
    setBusy(true);
    const body = {
      name: name.trim(),
      slug: (slug.trim() || name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")).replace(/^-|-$/g, ""),
      visible, sort: Number(sort) || 0,
    };
    try {
      if (editing) await adminApi.updateCategory(editing.id, body);
      else await adminApi.createCategory(body);
      ctx.toast(editing ? "Category updated" : "Category added", "ok");
      setShowForm(false); reload();
    } catch (err) { ctx.toast(errMsg(err), "err"); } finally { setBusy(false); }
  };
  const remove = (c: AdminCategory) => ctx.confirm({
    title: "Delete category?", body: `"${c.name}" will be deleted. Products in it keep their category name.`,
    actionLabel: "Delete",
    onConfirm: async () => {
      try { await adminApi.deleteCategory(c.id); ctx.toast("Category deleted", "ok"); reload(); }
      catch (e) { ctx.toast(errMsg(e), "err"); }
    },
  });

  return (
    <>
      <PageHead title="Categories" sub="Organise the store catalogue">
        <button type="button" className="adm-btn" disabled={offline} onClick={() => openForm()}>+ Add category</button>
      </PageHead>
      {offline ? <OfflineBanner /> : null}
      {showForm ? (
        <form className="adm-panel adm-mt" onSubmit={save}>
          <div className="adm-panel-title">{editing ? "Edit category" : "Add category"}</div>
          <div className="adm-spacer" />
          <div className="adm-grid2">
            <div>
              <label className="adm-flab" htmlFor="cat-name">Name</label>
              <input id="cat-name" className="adm-inp" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tops" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="cat-slug">Slug</label>
              <input id="cat-slug" className="adm-inp" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="tops" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="cat-sort">Sort order</label>
              <input id="cat-sort" className="adm-inp" inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} />
            </div>
          </div>
          <div className="adm-list-row"><span>Visible in store</span>
            <Switch label="Visible" on={visible} onChange={setVisible} /></div>
          <div className="adm-spacer" />
          <div className="adm-head-actions">
            <button type="submit" className="adm-btn" disabled={busy}>{busy ? "Saving…" : "Save category"}</button>
            <button type="button" className="adm-btn2" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      ) : null}
      {loading && !data ? <div className="adm-mt"><Loading /></div>
        : error && !data ? <div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div>
        : !data || data.length === 0 ? <div className="adm-mt"><EmptyState title="No categories yet" sub="Add your first category to organise products." /></div>
        : (
          <>
            <div className="adm-cards">
              {data.slice(0, 4).map((c) => (
                <div key={c.id} className="adm-card">
                  <div className="adm-num" style={{ fontSize: 22 }}>{c.name}</div>
                  <div className="adm-sub">{c.productCount ?? 0} products</div>
                  <div className="adm-spacer" />
                  <button type="button" className="adm-btn2" disabled={offline} onClick={() => openForm(c)}>Edit</button>
                </div>
              ))}
            </div>
            <DataTable head={["Category", "Slug", "Products", "Status", "Action"]}>
              {data.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td className="adm-mut">{c.slug}</td>
                  <td>{c.productCount ?? 0}</td>
                  <td><Pill value={c.visible ? "visible" : "hidden"} /></td>
                  <td>
                    <span className="adm-row-actions">
                      <button type="button" className="adm-link-btn" disabled={offline} onClick={() => openForm(c)}>Edit</button>
                      <span className="adm-mut">·</span>
                      <button type="button" className="adm-link-btn" disabled={offline}
                        onClick={async () => {
                          try { await adminApi.updateCategory(c.id, { visible: !c.visible }); ctx.toast(c.visible ? "Category hidden" : "Category visible", "ok"); reload(); }
                          catch (e) { ctx.toast(errMsg(e), "err"); }
                        }}>{c.visible ? "Hide" : "Show"}</button>
                      <span className="adm-mut">·</span>
                      <button type="button" className="adm-link-btn adm-danger" disabled={offline} onClick={() => remove(c)}>Delete</button>
                    </span>
                  </td>
                </tr>
              ))}
            </DataTable>
          </>
        )}
    </>
  );
}

/* ================= inventory ================= */
function InventoryScreen({ ctx }: ScreenProps) {
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [lowOnly, setLowOnly] = useState(params.get("lowStock") === "1");
  const [offline, setOffline] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState("");
  const { data, error, loading, reload } = useLoad(async () => {
    try { const r = await adminApi.inventory(q || undefined); setOffline(false); return r.items; }
    catch (e) {
      if (isNetworkError(e)) {
        setOffline(true);
        return fallbackProducts().filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()));
      }
      throw e;
    }
  }, [q]);

  const parseStock = (raw: string): number | null => {
    const stock = Number(raw);
    return raw.trim() === "" || !Number.isInteger(stock) || stock < 0 ? null : stock;
  };
  const saveVariantStock = async (v: AdminVariant, productName: string) => {
    const stock = parseStock(drafts[v.id] ?? String(v.stock));
    if (stock === null) { ctx.toast("Stock must be a whole number, 0 or more", "err"); return; }
    setSavingKey(v.id);
    try {
      await adminApi.updateVariantStock(v.id, stock);
      ctx.toast(`${productName} ${v.colour} / ${v.size} stock set to ${stock}`, "ok");
      setDrafts((d) => { const n = { ...d }; delete n[v.id]; return n; });
      reload();
    } catch (e) { ctx.toast(errMsg(e), "err"); }
    finally { setSavingKey(""); }
  };
  const saveProductStock = async (p: AdminProduct) => {
    const stock = parseStock(drafts[p.id] ?? String(p.stock));
    if (stock === null) { ctx.toast("Stock must be a whole number, 0 or more", "err"); return; }
    setSavingKey(p.id);
    try {
      await adminApi.updateStock(p.id, stock);
      ctx.toast(`${p.name} stock set to ${stock}`, "ok");
      setDrafts((d) => { const n = { ...d }; delete n[p.id]; return n; });
      reload();
    } catch (e) { ctx.toast(errMsg(e), "err"); }
    finally { setSavingKey(""); }
  };
  const bump = (key: string, current: number, delta: number) => {
    const cur = Number(drafts[key] ?? current);
    setDrafts((d) => ({ ...d, [key]: String(Math.max(0, (Number.isNaN(cur) ? current : cur) + delta)) }));
  };
  const stockControl = (key: string, current: number, label: string) => (
    <span className="adm-stock-ctl">
      <button type="button" className="adm-stock-btn" disabled={offline} aria-label={`Decrease ${label} stock`} onClick={() => bump(key, current, -1)}>−</button>
      <input className="adm-inp" inputMode="numeric" disabled={offline}
        value={drafts[key] ?? String(current)}
        onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
        aria-label={`${label} stock`} />
      <button type="button" className="adm-stock-btn" disabled={offline} aria-label={`Increase ${label} stock`} onClick={() => bump(key, current, 1)}>+</button>
    </span>
  );
  const statusPill = (stock: number, active = true) => !active
    ? <Pill value="hidden" />
    : stock === 0 ? <Pill value="out of stock" />
    : stock <= 3 ? <Pill value="low" /> : <Pill value="in stock" />;

  const rows = (data ?? []).flatMap((p) => {
    const variants = p.variants ?? [];
    if (variants.length === 0) {
      return !lowOnly || p.stock <= 3 ? [{ product: p, variant: null as AdminVariant | null }] : [];
    }
    return variants
      .filter((v) => !lowOnly || (v.active && v.stock <= 3))
      .map((v) => ({ product: p, variant: v as AdminVariant | null }));
  });
  const lowCount = (data ?? []).reduce((sum, p) =>
    sum + (p.variants?.length
      ? p.variants.filter((v) => v.active && v.stock <= 3).length
      : p.stock <= 3 ? 1 : 0), 0);

  return (
    <>
      <PageHead title="Inventory" sub="Size-wise stock levels across all products">
        <Link href="/admin/products/new" className="adm-btn">+ Add product</Link>
      </PageHead>
      {offline ? <OfflineBanner /> : null}
      <div className="adm-toolbar">
        <input className="adm-search" value={q} placeholder="Search product, SKU, colour…"
          onChange={(e) => setQ(e.target.value)} aria-label="Search inventory" />
        <Tabs options={["All stock", "Low stock"]} value={lowOnly ? "Low stock" : "All stock"}
          onChange={(v) => setLowOnly(v === "Low stock")} />
        {data ? <span className="adm-sub">{lowCount} low-stock variant{lowCount === 1 ? "" : "s"} (stock ≤ 3)</span> : null}
      </div>
      {loading && !data ? <Loading />
        : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
        : rows.length === 0 ? (
          <EmptyState title={lowOnly ? "Nothing is low on stock" : "No products in inventory"}
            sub={lowOnly ? "Every active variant has more than 3 in stock." : "Products will appear here once added."} />
        ) : (
          <DataTable head={["Product", "Colour / Size", "SKU", "Stock", "Level", "Status", "Action"]}>
            {rows.map(({ product: p, variant: v }) => v ? (
              <tr key={v.id}>
                <td><Thumb img={p.img} name={p.name} colour={v.colourHex ?? p.colourHex} />{p.name}</td>
                <td>{v.colour} · <b>{v.size}</b></td>
                <td className="adm-mut">{v.sku}</td>
                <td>{stockControl(v.id, v.stock, `${p.name} ${v.colour} ${v.size}`)}</td>
                <td>
                  <div className={`adm-bar${v.stock <= 3 ? " adm-bar-low" : ""}`}>
                    <i style={{ width: `${Math.min(100, v.stock * 4)}%` }} />
                  </div>
                </td>
                <td>{statusPill(v.stock, v.active)}</td>
                <td>
                  <button type="button" className="adm-link-btn"
                    disabled={offline || drafts[v.id] === undefined || savingKey === v.id}
                    onClick={() => saveVariantStock(v, p.name)}>
                    {savingKey === v.id ? "Saving…" : "Adjust"}
                  </button>
                </td>
              </tr>
            ) : (
              <tr key={p.id}>
                <td><Thumb img={p.img} name={p.name} colour={p.colourHex} />{p.name}</td>
                <td className="adm-mut">No variants</td>
                <td className="adm-mut">{p.sku ?? "—"}</td>
                <td>{stockControl(p.id, p.stock, p.name)}</td>
                <td>
                  <div className={`adm-bar${p.stock <= 3 ? " adm-bar-low" : ""}`}>
                    <i style={{ width: `${Math.min(100, p.stock * 2)}%` }} />
                  </div>
                </td>
                <td>{statusPill(p.stock)}</td>
                <td>
                  <span className="adm-row-actions">
                    <button type="button" className="adm-link-btn"
                      disabled={offline || drafts[p.id] === undefined || savingKey === p.id}
                      onClick={() => saveProductStock(p)}>
                      {savingKey === p.id ? "Saving…" : "Adjust"}
                    </button>
                    <Link href={`/admin/products/${p.id}/edit`} className="adm-link-btn">Add variants</Link>
                  </span>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
    </>
  );
}

/* ================= orders ================= */
function OrdersScreen() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [status, setStatus] = useState(() => { const s = params.get("status"); return s ? titleCase(s) : "All"; });
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad(
    () => adminApi.orders({ q: q || undefined, status: status === "All" ? undefined : status.toLowerCase(), page, limit: 20 }),
    [q, status, page],
  );
  const exportCsv = () => {
    if (!data) return;
    downloadCsv("fabriklo-orders.csv", [
      ["Order", "Customer", "Phone", "Zone", "Total (BDT)", "Status", "Date"],
      ...data.items.map((o) => [o.orderCode, o.customerName, o.phone ?? "", o.zone ?? "", o.total, o.status, formatDate(o.createdAt)]),
    ]);
  };
  return (
    <>
      <PageHead title="Orders" sub={data ? `${data.total} total orders` : "Customer orders"}>
        <button type="button" className="adm-btn2" disabled={!data} onClick={exportCsv}>Export CSV</button>
      </PageHead>
      <div className="adm-toolbar">
        <input className="adm-search" value={q} placeholder="Search order code, name, phone…"
          onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search orders" />
      </div>
      <Tabs options={["All", ...ORDER_STATUSES.map(titleCase)]} value={status}
        onChange={(v) => { setStatus(v); setPage(1); }} />
      {loading && !data ? <Loading />
        : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
        : !data || data.items.length === 0
          ? <EmptyState title="No orders yet" sub="New orders will appear here."
              action={<Link href="/admin/products" className="adm-btn">View products</Link>} />
          : (
            <>
              <DataTable head={["Order", "Customer", "Zone", "Total", "Status", "Action"]}>
                {data.items.map((o) => (
                  <tr key={o.id}>
                    <td>#{o.orderCode}</td>
                    <td>{o.customerName}</td>
                    <td className="adm-mut">{titleCase(o.zone)}</td>
                    <td>{formatTaka(o.total)}</td>
                    <td><Pill value={o.status} /></td>
                    <td><Link href={`/admin/orders/${o.id}`} className="adm-link-btn">View</Link></td>
                  </tr>
                ))}
              </DataTable>
              <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
            </>
          )}
    </>
  );
}

function OrderDetailsScreen({ ctx, id }: ScreenProps) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useLoad(async () => {
    const r = await adminApi.order(id ?? "");
    const ord = "order" in r ? r.order : r.item;
    setStatus(ord.status.toLowerCase());
    return ord;
  }, [id]);

  if (loading && !data) return <><PageHead title="Order" sub="Loading order…" /><div className="adm-mt"><Loading /></div></>;
  if (error || !data) return <><PageHead title="Order" sub="Order details" /><div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div></>;

  const o: AdminOrder = data;
  const paymentLabel = !o.paymentMethod || o.paymentMethod.toUpperCase() === "COD"
    ? "Cash on Delivery" : titleCase(o.paymentMethod);
  const flow = ["pending", "confirmed", "shipped", "delivered"];
  const flowLabels: Record<string, string> = {
    pending: "Order placed", confirmed: "Confirmed", shipped: "Shipped", delivered: "Delivered",
  };
  const reached = o.status.toLowerCase() === "cancelled" ? -1 : flow.indexOf(o.status.toLowerCase());
  const saveStatus = async () => {
    setBusy(true);
    try {
      await adminApi.updateOrderStatus(o.id, status);
      ctx.toast(`Order #${o.orderCode} marked ${titleCase(status)}`, "ok");
      reload();
    } catch (e) { ctx.toast(errMsg(e), "err"); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHead title={`Order #${o.orderCode}`}
        sub={`Placed ${formatDate(o.createdAt)} · ${paymentLabel}`}>
        <button type="button" className="adm-btn2" onClick={() => window.print()}>Print invoice</button>
        <Link href="/admin/orders" className="adm-btn2">Back to orders</Link>
      </PageHead>
      <div className="adm-grid2 adm-mt">
        <div className="adm-grid-main">
          <DataTable head={["Item", "Size", "Qty", "Price"]}>
            {(o.items ?? []).map((item) => (
              <tr key={item.id}>
                <td><Thumb img={item.product?.img} name={item.product?.name ?? item.name ?? "Item"} />{item.product?.name ?? item.name ?? "Item"}</td>
                <td className="adm-mut">{item.size ?? "—"}</td>
                <td>{item.qty}</td>
                <td>{formatTaka(item.unitPrice * item.qty)}</td>
              </tr>
            ))}
            {(o.items ?? []).length === 0 ? <tr><td colSpan={4} className="adm-mut">No items recorded.</td></tr> : null}
          </DataTable>
          <div className="adm-panel">
            <div className="adm-panel-title">Order timeline</div>
            {o.status.toLowerCase() === "cancelled" ? (
              <div className="adm-list-row">
                <span className="adm-pill adm-pill-red">●</span>
                <span style={{ flex: 1 }}><b>Cancelled</b><br /><span className="adm-mut">This order was cancelled.</span></span>
              </div>
            ) : flow.map((step, i) => (
              <div key={step} className="adm-list-row" style={{ justifyContent: "flex-start" }}>
                <span className={`adm-pill adm-timeline-dot${i <= reached ? " adm-pill-green" : ""}`}>●</span>
                <span>
                  <b>{flowLabels[step]}</b>
                  <br />
                  <span className="adm-mut">
                    {i === 0 ? formatDateTime(o.createdAt) : i <= reached ? "Done" : "Waiting"}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div className="adm-panel">
            <div className="adm-panel-title">Customer</div>
            <div className="adm-kv">
              {o.customerName}<br />
              {o.phone ?? "—"}<br />
              {o.email ? <>{o.email}<br /></> : null}
              {o.address ?? "—"}{o.zone ? ` · ${titleCase(o.zone)}` : ""}
            </div>
          </div>
          <div className="adm-panel">
            <div className="adm-panel-title">Payment summary</div>
            <div className="adm-kv">
              Subtotal <b>{formatTaka(o.subtotal)}</b><br />
              Delivery <b>{formatTaka(o.shipping ?? 0)}</b><br />
              Discount <b>−{formatTaka(o.discount ?? 0)}</b>
              <hr style={{ border: "1px solid #EEF0F6", margin: "8px 0" }} />
              Total <b>{formatTaka(o.total)}</b>
            </div>
          </div>
          <div className="adm-panel">
            <div className="adm-panel-title">Update status</div>
            <div className="adm-spacer" />
            <label className="adm-flab" htmlFor="ord-status">Status</label>
            <select id="ord-status" className="adm-inp" value={status} onChange={(e) => setStatus(e.target.value)}>
              {ORDER_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </select>
            <button type="button" className="adm-btn adm-btn-block" disabled={busy || status === o.status.toLowerCase()} onClick={saveStatus}>
              {busy ? "Saving…" : "Save status"}
            </button>
          </div>
        </div>
      </div>
      {/* print-only invoice */}
      <div className="adm-invoice" aria-hidden="true">
        <NextImage src="/brand/fabriklo-logo.png" alt="Fabriklo" width={180} height={52} style={{ height: 52, width: "auto" }} />
        <h1>Invoice #{o.orderCode}</h1>
        <div>{formatDateTime(o.createdAt)} · {paymentLabel}</div>
        <div style={{ marginTop: 14 }}>
          <b>{o.customerName}</b><br />{o.phone ?? ""}<br />{o.address ?? ""}
        </div>
        <table>
          <thead><tr><th>Item</th><th>Size</th><th>Qty</th><th>Price</th></tr></thead>
          <tbody>
            {(o.items ?? []).map((item) => (
              <tr key={item.id}>
                <td>{item.product?.name ?? item.name ?? "Item"}</td>
                <td>{item.size ?? "—"}</td><td>{item.qty}</td>
                <td>{formatTaka(item.unitPrice * item.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ textAlign: "right", lineHeight: 2 }}>
          Subtotal: {formatTaka(o.subtotal)}<br />
          Delivery: {formatTaka(o.shipping ?? 0)}<br />
          Discount: −{formatTaka(o.discount ?? 0)}<br />
          <b>Total: {formatTaka(o.total)}</b>
        </div>
        <div style={{ marginTop: 24 }}>Thank you for shopping with Fabriklo.</div>
      </div>
    </>
  );
}

/* ================= returns ================= */
const RETURN_STATUSES = ["pending", "approved", "rejected", "received", "refunded", "exchanged"];
function returnItems(r: AdminReturn): { productId: string; variantId?: string | null; size?: string | null; qty: number; exchangeSize?: string | null; exchangeColour?: string | null }[] {
  return Array.isArray(r.items) ? (r.items as never[]) : [];
}

function ReturnsScreen() {
  const params = useSearchParams();
  const initial = (params.get("status") ?? "").toLowerCase();
  const [tab, setTab] = useState(RETURN_STATUSES.includes(initial) ? titleCase(initial) : "All");
  const [q, setQ] = useState(params.get("q") ?? "");
  const [page, setPage] = useState(1);
  const status = tab === "All" ? undefined : tab.toLowerCase();
  const { data, error, loading, reload } = useLoad(
    () => adminApi.returns({ status, q: q || undefined, page, limit: 20 }), [status, q, page]);
  return (
    <>
      <PageHead title="Returns & exchanges" sub={data ? `${data.total} request${data.total === 1 ? "" : "s"}` : "Customer return and exchange requests"} />
      <div className="adm-toolbar">
        <input className="adm-search" value={q} placeholder="Search order code, customer, phone…"
          onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search returns" />
      </div>
      <Tabs options={["All", ...RETURN_STATUSES.map((s) => titleCase(s))]} value={tab}
        onChange={(v) => { setTab(v); setPage(1); }} />
      {loading && !data ? <Loading />
        : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
        : !data || data.items.length === 0 ? (
          <EmptyState title="No return requests here" sub="Customer return and exchange requests will appear here." />
        ) : (
          <>
            <DataTable head={["Order", "Customer", "Type", "Reason", "Items", "Status", "Date", "Action"]}>
              {data.items.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/admin/returns/${r.id}`} className="adm-link-btn">#{r.orderCode}</Link></td>
                  <td>{r.customerName}{r.phone ? <div className="adm-mut" style={{ fontSize: 12 }}>{r.phone}</div> : null}</td>
                  <td>{titleCase(r.type)}</td>
                  <td className="adm-mut">{r.reason}</td>
                  <td>{returnItems(r).reduce((sum, i) => sum + (i.qty || 0), 0)}</td>
                  <td><Pill value={r.status} /></td>
                  <td className="adm-mut">{formatDate(r.createdAt)}</td>
                  <td><Link href={`/admin/returns/${r.id}`} className="adm-link-btn">Review</Link></td>
                </tr>
              ))}
            </DataTable>
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>
        )}
    </>
  );
}

function ReturnDetailsScreen({ ctx, id }: ScreenProps) {
  const [status, setStatus] = useState("");
  const [adminNote, setAdminNote] = useState("");
  const [restock, setRestock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const { data, error, loading, reload } = useLoad(async () => {
    if (!id) return null;
    const r = await adminApi.returnRequest(id);
    setStatus(r.item.status);
    setAdminNote(r.item.adminNote ?? "");
    setRestock(false);
    return r.item;
  }, [id]);

  const doSave = async () => {
    if (!id || !data) return;
    setBusy(true); setSaveError("");
    try {
      await adminApi.updateReturn(id, {
        status, adminNote: adminNote.trim() || null,
        ...(restock && !data.restocked ? { restock: true } : {}),
      });
      ctx.toast(`Return #${data.orderCode} ${status}${restock && !data.restocked ? " · stock restored" : ""}`, "ok");
      reload();
    } catch (e) { setSaveError(errMsg(e)); ctx.toast(errMsg(e), "err"); }
    finally { setBusy(false); }
  };
  const save = () => {
    if (restock && data && !data.restocked) {
      ctx.confirm({
        title: "Restock returned items?",
        body: "Returned quantities will be added back to variant (or product) stock. This can only be done once.",
        actionLabel: "Save & restock",
        onConfirm: () => { void doSave(); },
      });
      return;
    }
    void doSave();
  };

  if (loading && !data) return <><PageHead title="Return request" /><div className="adm-mt"><Loading /></div></>;
  if (error || !data) return <><PageHead title="Return request" /><div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div></>;
  const items = returnItems(data);
  return (
    <>
      <PageHead title={`Return #${data.orderCode}`} sub={`${titleCase(data.type)} request · ${formatDateTime(data.createdAt)}`}>
        <Link href="/admin/returns" className="adm-btn2">← All returns</Link>
        <Link href={`/admin/orders/${data.orderCode}`} className="adm-btn2">View order</Link>
      </PageHead>
      <div className="adm-grid2 adm-mt">
        <div className="adm-panel adm-grid-main">
          <div className="adm-panel-title">Request details</div>
          <div className="adm-kv">
            <div>Customer <b>{data.customerName}</b></div>
            {data.phone ? <div>Phone <b>{data.phone}</b></div> : null}
            {data.email ? <div>Email <b>{data.email}</b></div> : null}
            <div>Type <b>{titleCase(data.type)}</b></div>
            <div>Status <b><Pill value={data.status} /></b></div>
            <div>Restocked <b>{data.restocked ? "Yes" : "No"}</b></div>
            {data.order ? <div>Order total <b>{formatTaka(data.order.total)}</b></div> : null}
          </div>
          <div className="adm-spacer" />
          <div className="adm-panel-title">Reason</div>
          <p className="adm-mut" style={{ fontSize: 13, lineHeight: 1.6 }}>{data.reason}</p>
          {data.details ? <p className="adm-mut" style={{ fontSize: 13, lineHeight: 1.6 }}>{data.details}</p> : null}
          <div className="adm-spacer" />
          <div className="adm-panel-title">Items</div>
          {items.length === 0 ? <div className="adm-sub" style={{ marginTop: 8 }}>No items recorded.</div>
            : items.map((i, idx) => (
              <div key={idx} className="adm-list-row">
                <span>{i.productId}{i.size ? ` · Size ${i.size}` : ""}
                  {i.exchangeSize || i.exchangeColour
                    ? <span className="adm-mut"> → exchange for {[i.exchangeColour, i.exchangeSize].filter(Boolean).join(" / ")}</span>
                    : null}
                </span>
                <b>× {i.qty}</b>
              </div>
            ))}
        </div>
        <div className="adm-panel">
          <div className="adm-panel-title">Update request</div>
          <div className="adm-spacer" />
          {saveError ? <div className="adm-alert-err" role="alert">{saveError}</div> : null}
          <label className="adm-flab" htmlFor="rt-status">Status</label>
          <select id="rt-status" className="adm-inp" value={status} onChange={(e) => setStatus(e.target.value)}>
            {RETURN_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
          </select>
          <label className="adm-flab" htmlFor="rt-note">Admin note</label>
          <textarea id="rt-note" className="adm-inp" rows={4} value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
            placeholder="Internal note — e.g. courier pickup booked, refund via bKash…" />
          <div className="adm-list-row">
            <span>Restock returned items{data.restocked ? " (already restocked)" : ""}</span>
            <Switch label="Restock returned items" on={data.restocked ? true : restock}
              disabled={Boolean(data.restocked)} onChange={setRestock} />
          </div>
          <div className="adm-spacer" />
          <button type="button" className="adm-btn adm-btn-block" disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save update"}
          </button>
        </div>
      </div>
    </>
  );
}

/* ================= customers ================= */
function CustomersScreen() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad(
    () => adminApi.customers({ q: q || undefined, page, limit: 20 }), [q, page]);
  return (
    <>
      <PageHead title="Customers" sub={data ? `${data.total.toLocaleString("en-IN")} registered customers` : "Registered customers"} />
      <div className="adm-toolbar">
        <input className="adm-search" value={q} placeholder="Search name, phone, email…"
          onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search customers" />
      </div>
      {loading && !data ? <Loading />
        : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
        : !data || data.items.length === 0 ? <EmptyState title="No customers found" sub="Customers will appear here after they register." />
        : (
          <>
            <DataTable head={["Customer", "Phone", "Zone", "Orders", "Total spent", "Action"]}>
              {data.items.map((c) => (
                <tr key={c.id}>
                  <td><span className="adm-thumb" style={{ background: "#5B6178" }}>{(c.name || "?").charAt(0)}</span>{c.name}</td>
                  <td className="adm-mut">{c.phone ?? "—"}</td>
                  <td className="adm-mut">{titleCase(c.addressZone)}</td>
                  <td>{c.orderCount ?? 0}</td>
                  <td>{formatTaka(c.totalSpent ?? 0)}</td>
                  <td><Link href={`/admin/customers/${c.id}`} className="adm-link-btn">View</Link></td>
                </tr>
              ))}
            </DataTable>
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>
        )}
    </>
  );
}

function CustomerDetailsScreen({ id }: ScreenProps) {
  const { data, error, loading, reload } = useLoad(() => adminApi.customer(id ?? ""), [id]);
  if (loading && !data) return <><PageHead title="Customer" sub="Loading customer…" /><div className="adm-mt"><Loading /></div></>;
  if (error || !data) return <><PageHead title="Customer" sub="Customer details" /><div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div></>;
  const c: AdminCustomer = data.customer;
  const spent = c.totalSpent ?? data.orders.reduce((s, o) => s + o.total, 0);
  return (
    <>
      <PageHead title={c.name}
        sub={`Customer${c.createdAt ? ` since ${formatDate(c.createdAt)}` : ""}${c.phoneVerified ? " · Phone verified" : ""}`}>
        <Link href="/admin/customers" className="adm-btn2">Back to customers</Link>
      </PageHead>
      <div className="adm-cards">
        <StatCard label="Orders" value={String(c.orderCount ?? data.orders.length)} />
        <StatCard label="Total spent" value={formatTaka(spent)} />
        <StatCard label="Phone verified" value={c.phoneVerified ? "Yes" : "No"} />
      </div>
      <div className="adm-grid2">
        <div className="adm-grid-main">
          {data.orders.length === 0
            ? <EmptyState title="No orders yet" sub="This customer has not ordered yet." />
            : (
              <DataTable head={["Order", "Date", "Total", "Status"]}>
                {data.orders.map((o) => (
                  <tr key={o.id}>
                    <td><Link href={`/admin/orders/${o.id}`} className="adm-link-btn">#{o.orderCode}</Link></td>
                    <td className="adm-mut">{formatDate(o.createdAt)}</td>
                    <td>{formatTaka(o.total)}</td>
                    <td><Pill value={o.status} /></td>
                  </tr>
                ))}
              </DataTable>
            )}
        </div>
        <div className="adm-panel">
          <div className="adm-panel-title">Contact &amp; address</div>
          <div className="adm-kv">
            {c.phone ?? "—"}<br />
            {c.email ?? "—"}<br />
            {c.address ?? "No saved address"}{c.addressZone ? ` · ${titleCase(c.addressZone)}` : ""}
          </div>
          {c.phone ? (
            <>
              <div className="adm-spacer" />
              <a className="adm-btn2" href={`tel:${c.phone}`}>Call customer</a>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}

/* ================= coupons ================= */
function CouponsScreen({ ctx }: ScreenProps) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AdminCoupon | null>(null);
  const [code, setCode] = useState("");
  const [type, setType] = useState("percent");
  const [value, setValue] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [minSpend, setMinSpend] = useState("");
  const [usageLimit, setUsageLimit] = useState("");
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useLoad(() => adminApi.coupons(), []);

  const openForm = (c?: AdminCoupon) => {
    setEditing(c ?? null); setCode(c?.code ?? ""); setType(c?.type ?? "percent");
    setValue(c ? String(c.value) : "");
    setExpiresAt(c?.expiresAt ? c.expiresAt.slice(0, 10) : "");
    setStartsAt(c?.startsAt ? c.startsAt.slice(0, 10) : "");
    setMinSpend(c?.minSpend ? String(c.minSpend) : "");
    setUsageLimit(c?.usageLimit ? String(c.usageLimit) : "");
    setActive(c?.active !== false); setShowForm(true);
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const v = Number(value);
    if (!code.trim()) { ctx.toast("Coupon code is required", "err"); return; }
    if (!value || Number.isNaN(v) || v <= 0) { ctx.toast("Discount value must be greater than 0", "err"); return; }
    if (type === "percent" && v > 100) { ctx.toast("Percent discount cannot exceed 100", "err"); return; }
    const min = minSpend.trim() === "" ? 0 : Number(minSpend);
    if (Number.isNaN(min) || min < 0) { ctx.toast("Minimum spend must be 0 or more", "err"); return; }
    const limit = usageLimit.trim() === "" ? null : Number(usageLimit);
    if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
      ctx.toast("Usage limit must be at least 1, or empty for unlimited", "err"); return;
    }
    if (startsAt && expiresAt && startsAt > expiresAt) {
      ctx.toast("Start date cannot be after the expiry date", "err"); return;
    }
    setBusy(true);
    const body = {
      code: code.trim().toUpperCase(), type, value: v, active,
      minSpend: min, usageLimit: limit,
      startsAt: startsAt || null, expiresAt: expiresAt || null,
    };
    try {
      if (editing) await adminApi.updateCoupon(editing.id, body);
      else await adminApi.createCoupon(body);
      ctx.toast(editing ? "Coupon updated" : "Coupon created", "ok");
      setShowForm(false); reload();
    } catch (err) { ctx.toast(errMsg(err), "err"); } finally { setBusy(false); }
  };
  const remove = (c: AdminCoupon) => ctx.confirm({
    title: "Delete coupon?", body: `Code ${c.code} will stop working immediately.`, actionLabel: "Delete",
    onConfirm: async () => {
      try { await adminApi.deleteCoupon(c.id); ctx.toast("Coupon deleted", "ok"); reload(); }
      catch (e) { ctx.toast(errMsg(e), "err"); }
    },
  });
  const discountLabel = (c: AdminCoupon) =>
    c.type === "percent" ? `${c.value}% off`
      : c.type === "freeship" || c.type === "free_shipping" || c.type === "free_delivery" ? "Free delivery"
      : `${formatTaka(c.value)} off`;

  return (
    <>
      <PageHead title="Coupons" sub="Discount codes and campaigns">
        <button type="button" className="adm-btn" onClick={() => openForm()}>+ Create coupon</button>
      </PageHead>
      {showForm ? (
        <form className="adm-panel adm-mt" onSubmit={save}>
          <div className="adm-panel-title">{editing ? "Edit coupon" : "Create coupon"}</div>
          <div className="adm-spacer" />
          <div className="adm-grid2">
            <div>
              <label className="adm-flab" htmlFor="cp-code">Code</label>
              <input id="cp-code" className="adm-inp" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="FABRIKLO10" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="cp-type">Type</label>
              <select id="cp-type" className="adm-inp" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="percent">Percent off</option>
                <option value="fixed">Fixed amount off (BDT)</option>
                <option value="freeship">Free delivery</option>
              </select>
            </div>
            <div>
              <label className="adm-flab" htmlFor="cp-value">Value</label>
              <input id="cp-value" className="adm-inp" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="10" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="cp-min">Minimum spend (BDT)</label>
              <input id="cp-min" className="adm-inp" inputMode="numeric" value={minSpend}
                onChange={(e) => setMinSpend(e.target.value)} placeholder="0 — no minimum" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="cp-limit">Usage limit</label>
              <input id="cp-limit" className="adm-inp" inputMode="numeric" value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)} placeholder="Empty — unlimited" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="cp-start">Starts</label>
              <input id="cp-start" type="date" className="adm-inp" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </div>
            <div>
              <label className="adm-flab" htmlFor="cp-exp">Expires</label>
              <input id="cp-exp" type="date" className="adm-inp" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </div>
          </div>
          <div className="adm-list-row"><span>Active</span><Switch label="Active" on={active} onChange={setActive} /></div>
          <div className="adm-spacer" />
          <div className="adm-head-actions">
            <button type="submit" className="adm-btn" disabled={busy}>{busy ? "Saving…" : "Save coupon"}</button>
            <button type="button" className="adm-btn2" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      ) : null}
      <div className="adm-mt">
        {loading && !data ? <Loading />
          : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
          : !data || data.items.length === 0 ? <EmptyState title="No coupons yet" sub="Create a discount code to run a campaign." />
          : (
            <DataTable head={["Code", "Discount", "Min spend", "Used / Limit", "Valid", "Status", "Action"]}>
              {data.items.map((c) => (
                <tr key={c.id}>
                  <td>{c.code}</td>
                  <td>{discountLabel(c)}</td>
                  <td>{c.minSpend ? formatTaka(c.minSpend) : "—"}</td>
                  <td>{c.used ?? 0}{c.usageLimit ? ` / ${c.usageLimit}` : " / ∞"}</td>
                  <td className="adm-mut">
                    {c.startsAt ? `${formatDate(c.startsAt)} → ` : ""}{c.expiresAt ? formatDate(c.expiresAt) : "No expiry"}
                  </td>
                  <td><Pill value={c.active ? "active" : "paused"} /></td>
                  <td>
                    <span className="adm-row-actions">
                      <button type="button" className="adm-link-btn" onClick={() => openForm(c)}>Edit</button>
                      <span className="adm-mut">·</span>
                      <button type="button" className="adm-link-btn adm-danger" onClick={() => remove(c)}>Delete</button>
                    </span>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
      </div>
    </>
  );
}

/* ================= reviews ================= */
function ReviewsScreen({ ctx }: ScreenProps) {
  const [tab, setTab] = useState("All");
  const { data, error, loading, reload } = useLoad(
    () => adminApi.reviews(tab === "All" ? undefined : tab.toLowerCase()), [tab]);
  const act = async (r: AdminReview, status: string) => {
    try { await adminApi.updateReview(r.id, status); ctx.toast(`Review ${status}`, "ok"); reload(); }
    catch (e) { ctx.toast(errMsg(e), "err"); }
  };
  const remove = (r: AdminReview) => ctx.confirm({
    title: "Delete review?", body: "This review will be permanently removed.", actionLabel: "Delete",
    onConfirm: async () => {
      try { await adminApi.deleteReview(r.id); ctx.toast("Review deleted", "ok"); reload(); }
      catch (e) { ctx.toast(errMsg(e), "err"); }
    },
  });
  return (
    <>
      <PageHead title="Reviews" sub="Customer product reviews" />
      <Tabs options={["All", "Pending", "Approved", "Hidden"]} value={tab} onChange={setTab} />
      {loading && !data ? <Loading />
        : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
        : !data || data.items.length === 0 ? <EmptyState title="No reviews here" sub="Customer reviews will appear here." />
        : (
          <DataTable head={["Customer", "Product", "Order", "Rating", "Review", "Status", "Action"]}>
            {data.items.map((r) => (
              <tr key={r.id}>
                <td>{r.customerName ?? r.name ?? "Customer"}
                  {r.createdAt ? <div className="adm-mut" style={{ fontSize: 12 }}>{formatDate(r.createdAt)}</div> : null}</td>
                <td className="adm-mut">{r.productName ?? r.product?.name ?? "—"}</td>
                <td>{r.orderCode
                  ? <Link href={`/admin/orders/${r.orderCode}`} className="adm-link-btn">#{r.orderCode}</Link>
                  : <span className="adm-mut">—</span>}</td>
                <td><span className="adm-stars">{"★".repeat(Math.max(0, Math.min(5, r.rating)))}{"☆".repeat(5 - Math.max(0, Math.min(5, r.rating)))}</span>
                  <span className="adm-mut"> {r.rating}/5</span></td>
                <td>
                  {r.title ? <b style={{ display: "block", fontSize: 13 }}>{r.title}</b> : null}
                  <span className="adm-mut">{r.comment ?? r.body ?? "—"}</span>
                </td>
                <td><Pill value={r.status} /></td>
                <td>
                  <span className="adm-row-actions">
                    {r.status !== "approved" ? <button type="button" className="adm-link-btn" onClick={() => act(r, "approved")}>Approve</button> : null}
                    {r.status !== "hidden" ? <button type="button" className="adm-link-btn" onClick={() => act(r, "hidden")}>Hide</button> : null}
                    <button type="button" className="adm-link-btn adm-danger" onClick={() => remove(r)}>Delete</button>
                  </span>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
    </>
  );
}

/* ================= blog ================= */
function BlogScreen({ ctx }: ScreenProps) {
  const [offline, setOffline] = useState(false);
  const { data, error, loading, reload } = useLoad(async () => {
    try { const r = await adminApi.blog(); setOffline(false); return r.items; }
    catch (e) { if (isNetworkError(e)) { setOffline(true); return fallbackBlog(); } throw e; }
  }, []);
  const remove = (p: AdminBlogPost) => ctx.confirm({
    title: "Delete blog post?", body: `"${p.title}" will be permanently removed.`, actionLabel: "Delete",
    onConfirm: async () => {
      try { await adminApi.deleteBlog(p.id); ctx.toast("Post deleted", "ok"); reload(); }
      catch (e) { ctx.toast(errMsg(e), "err"); }
    },
  });
  return (
    <>
      <PageHead title="Blog posts" sub="The Stitch Journal">
        <Link href="/admin/blog/new" className="adm-btn">+ New post</Link>
      </PageHead>
      {offline ? <OfflineBanner /> : null}
      <div className="adm-mt">
        {loading && !data ? <Loading />
          : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
          : !data || data.length === 0 ? <EmptyState title="No blog posts yet" sub="Write the first Stitch Journal story." />
          : (
            <DataTable head={["Title", "Category", "Status", "Date", "Action"]}>
              {data.map((p) => (
                <tr key={p.id}>
                  <td>{p.title}</td>
                  <td className="adm-mut">{p.category}</td>
                  <td><Pill value={p.status} /></td>
                  <td className="adm-mut">{formatDate(p.createdAt)}</td>
                  <td>
                    <span className="adm-row-actions">
                      <Link href={`/admin/blog/${p.id}/edit`} className="adm-link-btn">Edit</Link>
                      <span className="adm-mut">·</span>
                      <button type="button" className="adm-link-btn adm-danger" disabled={offline} onClick={() => remove(p)}>Delete</button>
                    </span>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
      </div>
    </>
  );
}

function BlogFormScreen({ ctx, id }: ScreenProps) {
  const isEdit = Boolean(id);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: "", slug: "", category: "Styling", cover: "", content: "", tags: "", status: "draft" });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const { loading, error, reload } = useLoad(async () => {
    if (!id) return null;
    const apply = (p: AdminBlogPost) => setForm({
      title: p.title, slug: p.slug, category: p.category, cover: p.cover ?? p.img ?? "",
      content: p.content ?? "",
      tags: Array.isArray(p.tags) ? p.tags.join(", ") : (p.tags ?? ""),
      status: p.status,
    });
    try {
      const res = await adminApi.blogPost(id);
      apply("post" in res ? res.post : "item" in res ? res.item : res);
      setOffline(false);
      return res;
    } catch (e) {
      if (isNetworkError(e)) {
        const p = fallbackBlog().find((x) => x.id === id);
        if (p) { setOffline(true); apply(p); return p; }
      }
      // Fall back to list lookup if single-post endpoint is unavailable.
      try {
        const list = await adminApi.blog();
        const p = list.items.find((x) => x.id === id);
        if (p) { apply(p); return p; }
      } catch { /* rethrow original */ }
      throw e;
    }
  }, [id]);

  const save = async (status: string) => {
    if (!form.title.trim()) { ctx.toast("Title is required", "err"); return; }
    if (!form.content.trim()) { ctx.toast("Content is required", "err"); return; }
    if (offline) { ctx.toast(OFFLINE_MSG, "err"); return; }
    setBusy(true);
    const body = {
      title: form.title.trim(),
      slug: (form.slug.trim() || form.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")).replace(/^-|-$/g, ""),
      category: form.category, cover: form.cover.trim(), content: form.content.trim(),
      tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean), status,
    };
    try {
      if (isEdit && id) await adminApi.updateBlog(id, body);
      else await adminApi.createBlog(body);
      ctx.toast(status === "published" ? "Post published" : "Draft saved", "ok");
      ctx.go("/admin/blog");
    } catch (e) { ctx.toast(errMsg(e), "err"); } finally { setBusy(false); }
  };

  if (isEdit && loading) return <><PageHead title="Edit blog post" sub="The Stitch Journal" /><div className="adm-mt"><Loading /></div></>;
  if (isEdit && error) return <><PageHead title="Edit blog post" sub="The Stitch Journal" /><div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div></>;

  return (
    <>
      <PageHead title={isEdit ? "Edit blog post" : "Add blog post"} sub="Write and publish a journal story">
        <button type="button" className="adm-btn2" disabled={busy || offline} onClick={() => save("draft")}>Save draft</button>
        <button type="button" className="adm-btn" disabled={busy || offline} onClick={() => save("published")}>
          {busy ? "Saving…" : "Publish post"}
        </button>
      </PageHead>
      {offline ? <OfflineBanner /> : null}
      <div className="adm-grid2 adm-mt">
        <div className="adm-panel adm-grid-main">
          <label className="adm-flab" htmlFor="bl-title">Title</label>
          <input id="bl-title" className="adm-inp" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="How to style Signal Red" />
          <ImageUploadField label="Cover image" kind="Blog" toast={ctx.toast}
            value={form.cover} onChange={(url) => set("cover", url)}
            disabled={offline} defaultCutout={false} />
          <label className="adm-flab" htmlFor="bl-content">Content</label>
          <textarea id="bl-content" className="adm-inp" rows={11} value={form.content}
            onChange={(e) => set("content", e.target.value)}
            placeholder="Red is not loud when the fit is right…" />
        </div>
        <div>
          <div className="adm-panel">
            <div className="adm-panel-title">Publish</div>
            <div className="adm-spacer" />
            <label className="adm-flab" htmlFor="bl-cat">Category</label>
            <select id="bl-cat" className="adm-inp" value={form.category} onChange={(e) => set("category", e.target.value)}>
              {["Styling", "Fit", "Fabric Care"].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <label className="adm-flab" htmlFor="bl-slug">Slug</label>
            <input id="bl-slug" className="adm-inp" value={form.slug} onChange={(e) => set("slug", e.target.value)} placeholder="how-to-style-signal-red" />
            <label className="adm-flab" htmlFor="bl-tags">Tags</label>
            <input id="bl-tags" className="adm-inp" value={form.tags} onChange={(e) => set("tags", e.target.value)} placeholder="styling, colour, tee" />
            <label className="adm-flab" htmlFor="bl-status">Status</label>
            <select id="bl-status" className="adm-inp" value={form.status} onChange={(e) => set("status", e.target.value)}>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
            </select>
            <button type="button" className="adm-btn adm-btn-block" disabled={busy || offline} onClick={() => save(form.status)}>
              {busy ? "Saving…" : form.status === "published" ? "Publish post" : "Save draft"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/* ================= media ================= */
function MediaScreen({ ctx }: ScreenProps) {
  const [tab, setTab] = useState("All");
  const [offline, setOffline] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState("Products");
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useLoad(async () => {
    try { const r = await adminApi.media(); setOffline(false); return r.items; }
    catch (e) { if (isNetworkError(e)) { setOffline(true); return fallbackMedia(); } throw e; }
  }, []);

  const items = (data ?? []).filter((m) => tab === "All" || (m.kind ?? "").toLowerCase() === tab.toLowerCase());
  const upload = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) { ctx.toast("Add an image URL or choose a file", "err"); return; }
    setBusy(true);
    try {
      await adminApi.createMedia({ name: name.trim() || url.split("/").pop() || "image", url: url.trim(), kind });
      ctx.toast("Media added", "ok");
      setName(""); setUrl(""); setShowForm(false); reload();
    } catch (err) { ctx.toast(errMsg(err), "err"); } finally { setBusy(false); }
  };
  const remove = (m: AdminMedia) => ctx.confirm({
    title: "Delete media?", body: `"${m.name}" will be removed from the library.`, actionLabel: "Delete",
    onConfirm: async () => {
      try { await adminApi.deleteMedia(m.id); ctx.toast("Media deleted", "ok"); reload(); }
      catch (e) { ctx.toast(errMsg(e), "err"); }
    },
  });
  const copyUrl = async (m: AdminMedia) => {
    try { await navigator.clipboard.writeText(m.url); ctx.toast("URL copied", "ok"); }
    catch { ctx.toast(m.url, "info"); }
  };

  return (
    <>
      <PageHead title="Media library" sub="Product photos, lookbook and banners">
        <button type="button" className="adm-btn" disabled={offline} onClick={() => setShowForm((s) => !s)}>+ Upload media</button>
      </PageHead>
      {offline ? <OfflineBanner /> : null}
      {showForm ? (
        <form className="adm-panel adm-mt" onSubmit={upload}>
          <div className="adm-panel-title">Upload media</div>
          <div className="adm-spacer" />
          <div className="adm-grid2">
            <div>
              <label className="adm-flab" htmlFor="md-name">Name</label>
              <input id="md-name" className="adm-inp" value={name} onChange={(e) => setName(e.target.value)} placeholder="hoodie-front.jpg" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="md-kind">Kind</label>
              <select id="md-kind" className="adm-inp" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="Products">Products</option>
                <option value="Lookbook">Lookbook</option>
                <option value="Banners">Banners</option>
              </select>
            </div>
          </div>
          <label className="adm-flab" htmlFor="md-url">Image URL</label>
          <input id="md-url" className="adm-inp" value={url.startsWith("data:") ? "" : url}
            onChange={(e) => setUrl(e.target.value)} placeholder="https://… or choose a file below" />
          <ImageUploadField key={kind} label="Media image" kind={kind} toast={ctx.toast}
            value={url} onChange={setUrl} onUploaded={reload} disabled={offline} />
          <div className="adm-spacer" />
          <div className="adm-head-actions">
            <button type="submit" className="adm-btn" disabled={busy}>{busy ? "Uploading…" : "Upload"}</button>
            <button type="button" className="adm-btn2" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      ) : null}
      <Tabs options={["All", "Products", "Lookbook", "Banners"]} value={tab} onChange={setTab} />
      {loading && !data ? <Loading />
        : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
        : items.length === 0 ? <EmptyState title="No media here" sub="Upload product photos, lookbook shots and banners." />
        : (
          <div className="adm-media-grid">
            {items.map((m) => (
              <div key={m.id} className="adm-media-item">
                <AdminImg className="adm-media-img" src={m.url} alt={m.name} width={360} height={300} />
                <div className="adm-media-name">{m.name}</div>
                <div className="adm-media-meta">
                  {titleCase(m.kind)}{m.size ? ` · ${typeof m.size === "number" ? `${Math.round(m.size / 1024)} KB` : m.size}` : ""}
                </div>
                <div className="adm-media-actions">
                  <button type="button" className="adm-link-btn" onClick={() => copyUrl(m)}>Copy URL</button>
                  <button type="button" className="adm-link-btn adm-danger" disabled={offline} onClick={() => remove(m)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
    </>
  );
}

/* ================= hero slides ================= */
interface HeroRow {
  id: string; title: string; tagline: string; image: string;
  productId: string; ctaLabel: string; ctaHref: string;
  active: boolean; sort: number;
}
function normalizeHero(s: HeroSlide, idx: number): HeroRow {
  return {
    id: s.id,
    title: s.title ?? "",
    tagline: s.tagline ?? s.subtitle ?? "",
    image: s.image ?? s.img ?? s.imageUrl ?? s.product?.img ?? "",
    productId: s.productId ?? s.product?.id ?? "",
    ctaLabel: s.ctaLabel ?? s.ctaText ?? s.cta ?? "Shop now",
    ctaHref: s.ctaHref ?? s.ctaUrl ?? s.href ?? "/shop",
    active: s.active ?? s.isActive ?? s.published ?? true,
    sort: s.sort ?? s.sortOrder ?? s.position ?? idx,
  };
}
const heroBody = (r: Omit<HeroRow, "id">): Record<string, unknown> => ({
  title: r.title.trim(), tagline: r.tagline.trim(), subtitle: r.tagline.trim(),
  image: r.image.trim(), img: r.image.trim(),
  productId: r.productId || null,
  ctaLabel: r.ctaLabel.trim() || "Shop now", ctaText: r.ctaLabel.trim() || "Shop now",
  ctaHref: r.ctaHref.trim() || "/shop", ctaUrl: r.ctaHref.trim() || "/shop",
  active: r.active, isActive: r.active, sort: r.sort, sortOrder: r.sort,
});
function fallbackHero(): HeroRow[] {
  return fallbackProducts().slice(0, 3).map((p, i) => ({
    id: `preview-${p.id}`, title: p.name, tagline: p.desc, image: p.img,
    productId: p.id, ctaLabel: "Shop now", ctaHref: `/shop?cat=${p.cat}`,
    active: true, sort: i,
  }));
}
function HeroPreviewCard({ slide, product }: { slide: Omit<HeroRow, "id" | "sort">; product?: AdminProduct }) {
  const img = slide.image || product?.img || "";
  return (
    <div className="adm-hero-preview" aria-label="Hero slide preview">
      <div className="adm-hero-preview-copy">
        <div className="adm-hero-preview-tag">{slide.tagline || "New drop"}</div>
        <div className="adm-hero-preview-title">{slide.title || "Your headline here"}</div>
        {product ? (
          <div className="adm-hero-preview-product">
            {product.name} · {formatTaka(product.price)}
          </div>
        ) : null}
        <span className="adm-hero-preview-cta">{slide.ctaLabel || "Shop now"}</span>
        <div className="adm-hero-preview-href">{slide.ctaHref || "/shop"}</div>
      </div>
      <div className="adm-hero-preview-media">
        {img
          ? <img src={img} alt="" loading="lazy" decoding="async" />
          : <span>No image</span>}
      </div>
      {!slide.active ? <span className="adm-pill adm-pill-yellow adm-hero-preview-off">Hidden</span> : null}
    </div>
  );
}

function HeroScreen({ ctx }: ScreenProps) {
  const [offline, setOffline] = useState(false);
  const [slides, setSlides] = useState<HeroRow[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null); // null=closed, "new"=add
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Omit<HeroRow, "id" | "sort">>({
    title: "", tagline: "", image: "", productId: "",
    ctaLabel: "Shop now", ctaHref: "/shop", active: true,
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const { error, loading, reload } = useLoad(async () => {
    let prods: AdminProduct[] = [];
    try {
      const r = await adminApi.products({ limit: 100 });
      prods = r.items ?? [];
    } catch (e) {
      if (isBackendOff(e)) prods = fallbackProducts();
      else throw e;
    }
    setProducts(prods);
    try {
      const r = await adminApi.heroSlides();
      const rows = (r.items ?? r.slides ?? []).map(normalizeHero)
        .sort((a, b) => a.sort - b.sort);
      setSlides(rows);
      setOffline(false);
      return rows;
    } catch (e) {
      if (isBackendOff(e)) {
        const rows = fallbackHero();
        setSlides(rows);
        setOffline(true);
        return rows;
      }
      throw e;
    }
  }, []);

  const productById = (id: string) => products.find((p) => p.id === id);
  const openForm = (row?: HeroRow) => {
    setEditingId(row ? row.id : "new");
    setForm(row
      ? { title: row.title, tagline: row.tagline, image: row.image, productId: row.productId, ctaLabel: row.ctaLabel, ctaHref: row.ctaHref, active: row.active }
      : { title: "", tagline: "", image: "", productId: "", ctaLabel: "Shop now", ctaHref: "/shop", active: true });
  };
  const pickProduct = (productId: string) => {
    const p = productById(productId);
    setForm((f) => ({
      ...f,
      productId,
      title: f.title.trim() || p?.name || "",
      tagline: f.tagline.trim() || p?.desc || "",
      image: f.image.trim() || p?.img || "",
      ctaHref: !f.ctaHref.trim() || f.ctaHref === "/shop"
        ? (p ? `/shop?cat=${p.cat}` : "/shop") : f.ctaHref,
    }));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) { ctx.toast("Slide title is required", "err"); return; }
    if (!form.image.trim() && !form.productId) {
      ctx.toast("Add an image or pick a product for this slide", "err"); return;
    }
    if (offline) { ctx.toast(OFFLINE_MSG, "err"); return; }
    setBusy(true);
    try {
      if (editingId && editingId !== "new") {
        const cur = slides.find((s) => s.id === editingId);
        await adminApi.updateHero(editingId, heroBody({ ...form, sort: cur?.sort ?? slides.length }));
        ctx.toast("Hero slide updated", "ok");
      } else {
        await adminApi.createHero(heroBody({ ...form, sort: slides.length }));
        ctx.toast("Hero slide added", "ok");
      }
      setEditingId(null);
      reload();
    } catch (err) { ctx.toast(errMsg(err), "err"); } finally { setBusy(false); }
  };

  const remove = (row: HeroRow) => ctx.confirm({
    title: "Delete hero slide?",
    body: `"${row.title}" will be removed from the homepage hero.`,
    actionLabel: "Delete",
    onConfirm: async () => {
      try {
        await adminApi.deleteHero(row.id);
        ctx.toast("Hero slide deleted", "ok");
        if (editingId === row.id) setEditingId(null);
        reload();
      } catch (e) { ctx.toast(errMsg(e), "err"); }
    },
  });

  const toggleActive = async (row: HeroRow, active: boolean) => {
    setSlides((s) => s.map((x) => (x.id === row.id ? { ...x, active } : x)));
    try {
      await adminApi.updateHero(row.id, heroBody({ ...row, active }));
      ctx.toast(active ? "Slide is live in the hero" : "Slide hidden from the hero", "ok");
    } catch (e) { ctx.toast(errMsg(e), "err"); reload(); }
  };

  const move = async (idx: number, dir: -1 | 1) => {
    const next = [...slides];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    const ordered = next.map((s, i) => ({ ...s, sort: i }));
    setSlides(ordered);
    try {
      await adminApi.reorderHero(ordered.map((s) => s.id));
      ctx.toast("Hero order saved", "ok");
    } catch (e) {
      // Older backends may only accept per-slide sort updates.
      try {
        await Promise.all(ordered.map((s) => adminApi.updateHero(s.id, heroBody(s))));
        ctx.toast("Hero order saved", "ok");
      } catch {
        ctx.toast(errMsg(e), "err");
        reload();
      }
    }
  };

  const previewSlide = editingId
    ? form
    : slides.find((s) => s.active) ?? slides[0] ?? form;
  const previewProduct = productById(previewSlide.productId);

  return (
    <>
      <PageHead title="Hero" sub="Homepage hero slides — order, product, image and call to action">
        <button type="button" className="adm-btn" disabled={offline} onClick={() => openForm()}>
          + Add slide
        </button>
      </PageHead>
      {offline ? <OfflineBanner /> : null}
      {loading && slides.length === 0 ? <div className="adm-mt"><Loading /></div>
        : error && slides.length === 0 ? <div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div>
        : (
          <>
            <div className="adm-panel adm-mt">
              <div className="adm-panel-title">Live preview{editingId ? " — editing" : " — first active slide"}</div>
              <div className="adm-panel-sub">How this slide reads on the homepage hero.</div>
              <div className="adm-spacer" />
              <HeroPreviewCard slide={previewSlide} product={previewProduct} />
            </div>

            {editingId ? (
              <form className="adm-panel" onSubmit={save}>
                <div className="adm-panel-title">{editingId === "new" ? "Add hero slide" : "Edit hero slide"}</div>
                <div className="adm-spacer" />
                <div className="adm-grid2">
                  <div>
                    <label className="adm-flab" htmlFor="hero-product">Product</label>
                    <select id="hero-product" className="adm-inp" value={form.productId}
                      onChange={(e) => pickProduct(e.target.value)}>
                      <option value="">No product — custom slide</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.name} · {formatTaka(p.price)}</option>
                      ))}
                    </select>
                    <label className="adm-flab" htmlFor="hero-title">Title</label>
                    <input id="hero-title" className="adm-inp" value={form.title}
                      onChange={(e) => set("title", e.target.value)} placeholder="Midnight Stitch Hoodie" />
                    <label className="adm-flab" htmlFor="hero-tagline">Tagline</label>
                    <input id="hero-tagline" className="adm-inp" value={form.tagline}
                      onChange={(e) => set("tagline", e.target.value)} placeholder="Heavyweight fleece, tonal stitch" />
                    <div className="adm-grid2">
                      <div>
                        <label className="adm-flab" htmlFor="hero-cta">CTA label</label>
                        <input id="hero-cta" className="adm-inp" value={form.ctaLabel}
                          onChange={(e) => set("ctaLabel", e.target.value)} placeholder="Shop now" />
                      </div>
                      <div>
                        <label className="adm-flab" htmlFor="hero-href">CTA link</label>
                        <input id="hero-href" className="adm-inp" value={form.ctaHref}
                          onChange={(e) => set("ctaHref", e.target.value)} placeholder="/shop?cat=Layers" />
                      </div>
                    </div>
                    <div className="adm-list-row"><span>Active in hero</span>
                      <Switch label="Active in hero" on={form.active} onChange={(v) => set("active", v)} /></div>
                  </div>
                  <div>
                    <ImageUploadField label="Hero image" kind="Hero" toast={ctx.toast}
                      value={form.image} onChange={(url) => set("image", url)}
                      disabled={offline} defaultCutout />
                    {previewProduct && form.image !== previewProduct.img ? (
                      <button type="button" className="adm-btn2"
                        onClick={() => set("image", previewProduct.img)}>
                        Use product image
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="adm-spacer" />
                <div className="adm-head-actions">
                  <button type="submit" className="adm-btn" disabled={busy || offline}>
                    {busy ? "Saving…" : editingId === "new" ? "Add slide" : "Save slide"}
                  </button>
                  <button type="button" className="adm-btn2" onClick={() => setEditingId(null)}>Cancel</button>
                </div>
              </form>
            ) : null}

            {slides.length === 0 ? (
              <EmptyState title="No hero slides yet"
                sub="Add your first slide — pick a product, write a headline, upload a cutout shot."
                action={<button type="button" className="adm-btn" disabled={offline} onClick={() => openForm()}>+ Add slide</button>} />
            ) : (
              <DataTable head={["#", "Slide", "Product", "CTA", "Active", "Order", "Action"]}>
                {slides.map((row, idx) => {
                  const p = productById(row.productId);
                  return (
                    <tr key={row.id}>
                      <td className="adm-mut">{idx + 1}</td>
                      <td>
                        <Thumb img={row.image || p?.img} name={row.title} />
                        {row.title}
                        {row.tagline ? <div className="adm-mut" style={{ fontSize: 12 }}>{row.tagline}</div> : null}
                      </td>
                      <td className="adm-mut">{p ? p.name : row.productId ? row.productId : "Custom"}</td>
                      <td className="adm-mut">{row.ctaLabel}<div style={{ fontSize: 12 }}>{row.ctaHref}</div></td>
                      <td>
                        <Switch label={`Active: ${row.title}`} on={row.active} disabled={offline}
                          onChange={(v) => void toggleActive(row, v)} />
                      </td>
                      <td>
                        <span className="adm-row-actions">
                          <button type="button" className="adm-stock-btn" aria-label={`Move ${row.title} up`}
                            disabled={offline || idx === 0} onClick={() => void move(idx, -1)}>↑</button>
                          <button type="button" className="adm-stock-btn" aria-label={`Move ${row.title} down`}
                            disabled={offline || idx === slides.length - 1} onClick={() => void move(idx, 1)}>↓</button>
                        </span>
                      </td>
                      <td>
                        <span className="adm-row-actions">
                          <button type="button" className="adm-link-btn" disabled={offline} onClick={() => openForm(row)}>Edit</button>
                          <span className="adm-mut">·</span>
                          <button type="button" className="adm-link-btn adm-danger" disabled={offline} onClick={() => remove(row)}>Delete</button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </DataTable>
            )}
          </>
        )}
    </>
  );
}

/* ================= homepage content ================= */
type ContentKey = "marquee" | "categories" | "lookbook" | "story" | "newsletter" | "footer";
interface ContentItem { title: string; subtitle: string; image: string; href: string }
interface SiteContent {
  marqueeText: string;
  categories: { title: string; subtitle: string; items: ContentItem[] };
  lookbook: { title: string; subtitle: string; items: ContentItem[] };
  story: { label: string; title: string; body: string; image: string; steps: { title: string; body: string }[] };
  newsletter: { label: string; title: string; body: string; buttonLabel: string; placeholder: string };
  footer: { tagline: string; copyright: string; columns: { title: string; linksText: string }[] };
}
const CONTENT_DEFAULTS: SiteContent = {
  marqueeText: "New drop live\nNot for everyone\nAlways for you\nCash on delivery across Bangladesh",
  categories: {
    title: "Shop by category", subtitle: "Four ways in. One thread through all of it.",
    items: PRODUCT_CATS.map((name) => ({ title: name, subtitle: "", image: "", href: `/shop?cat=${name}` })),
  },
  lookbook: {
    title: "The lookbook", subtitle: "Worn your way, on the street.",
    items: [{ title: "Street look 01", subtitle: "", image: "", href: "/lookbook" }],
  },
  story: {
    label: "06 — Our Story", title: "It's you.",
    body: "Look closely at our mark: five pieces of cloth, held together by a single dashed stitch. That is the whole idea of Fabriklo — different colours, different people, one thread running through all of it. Not for everyone. Always for you.",
    image: "/images/fabriklo-asset-091867.png",
    steps: [
      { title: "Cut", body: "Every piece starts as a bold block of colour — navy, red, green, magenta, mint. No noise, no filler." },
      { title: "Stitch", body: "The dashed stitch is our signature. You will find it on seams, pockets and hems across the drop." },
      { title: "Wear", body: "Then it becomes yours. Mix the colours your way — the outfit is finished by the person wearing it." },
    ],
  },
  newsletter: {
    label: "First to know", title: "The next drop has your name on it",
    body: "Join the list for early access to new colours, restocks and members-only pieces.",
    buttonLabel: "Join the List", placeholder: "your@email.com",
  },
  footer: {
    tagline: "Not for everyone. Always for you.", copyright: "© 2026 Fabriklo",
    columns: [
      { title: "Shop", linksText: PRODUCT_CATS.map((c) => `${c} | /shop?cat=${c}`).join("\n") },
      { title: "Explore", linksText: "The Rail | /#rail\nLookbook | /lookbook\nOur Story | /about\nBlog | /blog" },
      { title: "Help", linksText: "Size Guide | /size-guide\nDelivery | /delivery\nReturns | /returns\nFAQ | /faq\nContact | /contact" },
    ],
  },
};
const asRec = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const asStr = (v: unknown, fallback = ""): string => typeof v === "string" ? v : fallback;
const parseMaybeJson = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  try { return JSON.parse(v) as unknown; } catch { return v; }
};
/** Read the content map tolerantly across backend response shapes. */
function parseContentMap(raw: Record<string, unknown>): Record<string, unknown> {
  const list = raw.items;
  if (Array.isArray(list)) {
    const map: Record<string, unknown> = {};
    for (const entry of list) {
      const r = asRec(entry);
      if (typeof r.key === "string") map[r.key] = parseMaybeJson(r.value);
    }
    return map;
  }
  const nested = asRec(raw.content ?? raw.items ?? raw.values);
  return Object.keys(nested).length ? nested : raw;
}
const toItems = (v: unknown, fallback: ContentItem[]): ContentItem[] => {
  if (!Array.isArray(v) || v.length === 0) return fallback;
  return v.map((entry) => {
    const r = asRec(entry);
    return {
      title: asStr(r.title ?? r.name),
      subtitle: asStr(r.subtitle ?? r.caption ?? r.slug),
      image: asStr(r.image ?? r.img),
      href: asStr(r.href ?? r.link),
    };
  });
};
function contentFromMap(map: Record<string, unknown>): SiteContent {
  const d = CONTENT_DEFAULTS;
  const marquee = parseMaybeJson(map.marquee);
  const marqueeRec = asRec(marquee);
  const marqueeItems = Array.isArray(marquee) ? marquee : marqueeRec.items;
  const cats = asRec(parseMaybeJson(map.categories));
  const look = asRec(parseMaybeJson(map.lookbook));
  const story = asRec(parseMaybeJson(map.story));
  const news = asRec(parseMaybeJson(map.newsletter));
  const foot = asRec(parseMaybeJson(map.footer));
  const steps = Array.isArray(story.steps) && story.steps.length
    ? story.steps.map((s) => { const r = asRec(s); return { title: asStr(r.title), body: asStr(r.body ?? r.text) }; })
    : d.story.steps;
  const columns = Array.isArray(foot.columns) && foot.columns.length
    ? foot.columns.map((c) => {
        const r = asRec(c);
        const links = Array.isArray(r.links) ? r.links : [];
        return {
          title: asStr(r.title),
          linksText: links.map((l) => {
            const lr = asRec(l);
            return `${asStr(lr.label ?? lr.title)} | ${asStr(lr.href ?? lr.url)}`;
          }).join("\n"),
        };
      })
    : d.footer.columns;
  return {
    marqueeText: Array.isArray(marqueeItems)
      ? marqueeItems.map((x) => String(x)).join("\n")
      : asStr(marqueeRec.text, d.marqueeText),
    categories: {
      title: asStr(cats.title, d.categories.title),
      subtitle: asStr(cats.subtitle, d.categories.subtitle),
      items: toItems(cats.items, d.categories.items),
    },
    lookbook: {
      title: asStr(look.title, d.lookbook.title),
      subtitle: asStr(look.subtitle, d.lookbook.subtitle),
      items: toItems(look.items, d.lookbook.items),
    },
    story: {
      label: asStr(story.label, d.story.label),
      title: asStr(story.title, d.story.title),
      body: asStr(story.body ?? story.text, d.story.body),
      image: asStr(story.image ?? story.img, d.story.image),
      steps,
    },
    newsletter: {
      label: asStr(news.label, d.newsletter.label),
      title: asStr(news.title ?? news.heading, d.newsletter.title),
      body: asStr(news.body ?? news.text, d.newsletter.body),
      buttonLabel: asStr(news.buttonLabel ?? news.button, d.newsletter.buttonLabel),
      placeholder: asStr(news.placeholder, d.newsletter.placeholder),
    },
    footer: {
      tagline: asStr(foot.tagline, d.footer.tagline),
      copyright: asStr(foot.copyright, d.footer.copyright),
      columns,
    },
  };
}
const lines = (text: string): string[] => text.split("\n").map((l) => l.trim()).filter(Boolean);
function contentValue(key: ContentKey, c: SiteContent): ContentValue {
  switch (key) {
    case "marquee": return { items: lines(c.marqueeText) };
    case "categories": return {
      title: c.categories.title.trim(), subtitle: c.categories.subtitle.trim(),
      items: c.categories.items.map((i) => ({
        title: i.title.trim(), name: i.title.trim(), subtitle: i.subtitle.trim(),
        image: i.image.trim(), img: i.image.trim(),
        href: i.href.trim() || `/shop?cat=${i.title.trim()}`,
      })),
    };
    case "lookbook": return {
      title: c.lookbook.title.trim(), subtitle: c.lookbook.subtitle.trim(),
      items: c.lookbook.items.map((i) => ({
        title: i.title.trim(), subtitle: i.subtitle.trim(), caption: i.subtitle.trim(),
        image: i.image.trim(), img: i.image.trim(), href: i.href.trim() || "/lookbook",
      })),
    };
    case "story": return {
      label: c.story.label.trim(), title: c.story.title.trim(), body: c.story.body.trim(),
      image: c.story.image.trim(),
      steps: c.story.steps.map((s) => ({ title: s.title.trim(), body: s.body.trim() })),
    };
    case "newsletter": return {
      label: c.newsletter.label.trim(), title: c.newsletter.title.trim(),
      body: c.newsletter.body.trim(), buttonLabel: c.newsletter.buttonLabel.trim(),
      placeholder: c.newsletter.placeholder.trim(),
    };
    case "footer": return {
      tagline: c.footer.tagline.trim(), copyright: c.footer.copyright.trim(),
      columns: c.footer.columns.map((col) => ({
        title: col.title.trim(),
        links: lines(col.linksText).map((line) => {
          const [label, href] = line.split("|").map((x) => x.trim());
          return { label: label ?? "", href: href ?? "" };
        }).filter((l) => l.label),
      })),
    };
  }
}

function ContentScreen({ ctx }: ScreenProps) {
  const [offline, setOffline] = useState(false);
  const [content, setContent] = useState<SiteContent>(CONTENT_DEFAULTS);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<ContentKey | null>(null);

  const { error, loading, reload } = useLoad(async () => {
    try {
      const raw = await adminApi.content();
      const next = contentFromMap(parseContentMap(raw));
      setContent(next);
      setSaved(Object.fromEntries(
        (["marquee", "categories", "lookbook", "story", "newsletter", "footer"] as ContentKey[]).map((k) => [k, JSON.stringify(contentValue(k, next))]),
      ));
      setOffline(false);
      return next;
    } catch (e) {
      if (isBackendOff(e)) {
        setContent(CONTENT_DEFAULTS);
        setSaved({});
        setOffline(true);
        return CONTENT_DEFAULTS;
      }
      throw e;
    }
  }, []);

  const dirty = (key: ContentKey): boolean =>
    !offline && saved[key] !== undefined && saved[key] !== JSON.stringify(contentValue(key, content));

  const save = async (key: ContentKey, label: string) => {
    if (offline) { ctx.toast(OFFLINE_MSG, "err"); return; }
    if (key === "marquee" && lines(content.marqueeText).length === 0) {
      ctx.toast("Add at least one marquee line", "err"); return;
    }
    if (key === "newsletter" && !content.newsletter.title.trim()) {
      ctx.toast("Newsletter heading is required", "err"); return;
    }
    if (key === "footer" && content.footer.columns.some((c) => !c.title.trim())) {
      ctx.toast("Every footer column needs a title", "err"); return;
    }
    setBusyKey(key);
    try {
      const value = contentValue(key, content);
      await adminApi.saveContent(key, value);
      setSaved((s) => ({ ...s, [key]: JSON.stringify(value) }));
      ctx.toast(`${label} saved`, "ok");
    } catch (e) { ctx.toast(errMsg(e), "err"); } finally { setBusyKey(null); }
  };

  const sectionHead = (key: ContentKey, title: string, sub: string) => (
    <div className="adm-head">
      <div>
        <div className="adm-panel-title">{title}</div>
        <div className="adm-panel-sub">{sub}</div>
      </div>
      <div className="adm-head-actions">
        {dirty(key) ? <span className="adm-pill adm-pill-yellow">Unsaved changes</span> : null}
        <button type="button" className="adm-btn" disabled={offline || busyKey === key}
          onClick={() => void save(key, title)}>
          {busyKey === key ? "Saving…" : `Save ${title.toLowerCase()}`}
        </button>
      </div>
    </div>
  );

  const itemEditor = (
    key: "categories" | "lookbook", items: ContentItem[],
    update: (items: ContentItem[]) => void, kind: string,
  ) => (
    <>
      {items.map((item, idx) => {
        const patch = (p: Partial<ContentItem>) =>
          update(items.map((x, i) => (i === idx ? { ...x, ...p } : x)));
        return (
          <div key={idx} className="adm-content-item">
            <div className="adm-grid2">
              <div>
                <label className="adm-flab" htmlFor={`${key}-title-${idx}`}>Title</label>
                <input id={`${key}-title-${idx}`} className="adm-inp" value={item.title}
                  onChange={(e) => patch({ title: e.target.value })} placeholder="Tops" />
                <label className="adm-flab" htmlFor={`${key}-sub-${idx}`}>Subtitle / caption</label>
                <input id={`${key}-sub-${idx}`} className="adm-inp" value={item.subtitle}
                  onChange={(e) => patch({ subtitle: e.target.value })} placeholder="Optional line" />
                <label className="adm-flab" htmlFor={`${key}-href-${idx}`}>Link</label>
                <input id={`${key}-href-${idx}`} className="adm-inp" value={item.href}
                  onChange={(e) => patch({ href: e.target.value })} placeholder="/shop?cat=Tops" />
                <span className="adm-row-actions">
                  <button type="button" className="adm-stock-btn" aria-label="Move up" disabled={idx === 0}
                    onClick={() => { const n = [...items]; [n[idx - 1], n[idx]] = [n[idx], n[idx - 1]]; update(n); }}>↑</button>
                  <button type="button" className="adm-stock-btn" aria-label="Move down" disabled={idx === items.length - 1}
                    onClick={() => { const n = [...items]; [n[idx + 1], n[idx]] = [n[idx], n[idx + 1]]; update(n); }}>↓</button>
                  <button type="button" className="adm-link-btn adm-danger"
                    onClick={() => ctx.confirm({
                      title: "Remove item?", body: `"${item.title || "This item"}" will be removed when you save.`,
                      actionLabel: "Remove",
                      onConfirm: () => update(items.filter((_, i) => i !== idx)),
                    })}>Remove</button>
                </span>
              </div>
              <ImageUploadField label={`${item.title || "Item"} image`} kind={kind} toast={ctx.toast}
                value={item.image} onChange={(url) => patch({ image: url })}
                disabled={offline} defaultCutout={key === "categories"} compact />
            </div>
          </div>
        );
      })}
      <button type="button" className="adm-btn2" disabled={offline}
        onClick={() => update([...items, { title: "", subtitle: "", image: "", href: "" }])}>
        + Add item
      </button>
    </>
  );

  if (loading && !offline && Object.keys(saved).length === 0) {
    return <><PageHead title="Content" sub="Homepage sections, saved per block" /><div className="adm-mt"><Loading /></div></>;
  }
  if (error && !offline && Object.keys(saved).length === 0) {
    return <><PageHead title="Content" sub="Homepage sections, saved per block" /><div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div></>;
  }

  const c = content;
  return (
    <>
      <PageHead title="Content" sub="Homepage marquee, categories, lookbook, story, newsletter and footer — each block saves on its own" />
      {offline ? <OfflineBanner /> : null}

      <div className="adm-panel adm-mt">
        {sectionHead("marquee", "Marquee", "Scrolling strip lines, one per line.")}
        <div className="adm-spacer" />
        <label className="adm-flab" htmlFor="ct-marquee">Lines</label>
        <textarea id="ct-marquee" className="adm-inp" rows={4} value={c.marqueeText}
          onChange={(e) => setContent((s) => ({ ...s, marqueeText: e.target.value }))}
          placeholder={"New drop live\nNot for everyone"} />
        <div className="adm-content-preview adm-marquee-preview" aria-label="Marquee preview">
          {lines(c.marqueeText).map((l, i) => <span key={i}>{l} ✦</span>)}
        </div>
      </div>

      <div className="adm-panel">
        {sectionHead("categories", "Categories", "Homepage category cards.")}
        <div className="adm-spacer" />
        <div className="adm-grid2">
          <div>
            <label className="adm-flab" htmlFor="ct-cat-title">Section title</label>
            <input id="ct-cat-title" className="adm-inp" value={c.categories.title}
              onChange={(e) => setContent((s) => ({ ...s, categories: { ...s.categories, title: e.target.value } }))} />
          </div>
          <div>
            <label className="adm-flab" htmlFor="ct-cat-sub">Section subtitle</label>
            <input id="ct-cat-sub" className="adm-inp" value={c.categories.subtitle}
              onChange={(e) => setContent((s) => ({ ...s, categories: { ...s.categories, subtitle: e.target.value } }))} />
          </div>
        </div>
        {itemEditor("categories", c.categories.items,
          (items) => setContent((s) => ({ ...s, categories: { ...s.categories, items } })), "Categories")}
        <div className="adm-content-preview" aria-label="Categories preview">
          <b>{c.categories.title}</b>
          <div className="adm-preview-chips">
            {c.categories.items.map((i, idx) => <span key={idx} className="adm-pill">{i.title || "Untitled"}</span>)}
          </div>
        </div>
      </div>

      <div className="adm-panel">
        {sectionHead("lookbook", "Lookbook", "Homepage lookbook shots. Cutout stays off for lifestyle photos unless you switch it on.")}
        <div className="adm-spacer" />
        <div className="adm-grid2">
          <div>
            <label className="adm-flab" htmlFor="ct-look-title">Section title</label>
            <input id="ct-look-title" className="adm-inp" value={c.lookbook.title}
              onChange={(e) => setContent((s) => ({ ...s, lookbook: { ...s.lookbook, title: e.target.value } }))} />
          </div>
          <div>
            <label className="adm-flab" htmlFor="ct-look-sub">Section subtitle</label>
            <input id="ct-look-sub" className="adm-inp" value={c.lookbook.subtitle}
              onChange={(e) => setContent((s) => ({ ...s, lookbook: { ...s.lookbook, subtitle: e.target.value } }))} />
          </div>
        </div>
        {itemEditor("lookbook", c.lookbook.items,
          (items) => setContent((s) => ({ ...s, lookbook: { ...s.lookbook, items } })), "Lookbook")}
        <div className="adm-content-preview" aria-label="Lookbook preview">
          <b>{c.lookbook.title}</b>
          <div className="adm-preview-thumbs">
            {c.lookbook.items.map((i, idx) => i.image
              ? <img key={idx} src={i.image} alt={i.title} loading="lazy" decoding="async" />
              : <span key={idx} className="adm-preview-thumb-empty">{i.title || "No image"}</span>)}
          </div>
        </div>
      </div>

      <div className="adm-panel">
        {sectionHead("story", "Story", "Our Story section and its steps.")}
        <div className="adm-spacer" />
        <div className="adm-grid2">
          <div>
            <label className="adm-flab" htmlFor="ct-story-label">Label</label>
            <input id="ct-story-label" className="adm-inp" value={c.story.label}
              onChange={(e) => setContent((s) => ({ ...s, story: { ...s.story, label: e.target.value } }))} />
            <label className="adm-flab" htmlFor="ct-story-title">Title</label>
            <input id="ct-story-title" className="adm-inp" value={c.story.title}
              onChange={(e) => setContent((s) => ({ ...s, story: { ...s.story, title: e.target.value } }))} />
            <label className="adm-flab" htmlFor="ct-story-body">Body</label>
            <textarea id="ct-story-body" className="adm-inp" rows={5} value={c.story.body}
              onChange={(e) => setContent((s) => ({ ...s, story: { ...s.story, body: e.target.value } }))} />
          </div>
          <ImageUploadField label="Story image" kind="Story" toast={ctx.toast}
            value={c.story.image} disabled={offline} defaultCutout={false}
            onChange={(url) => setContent((s) => ({ ...s, story: { ...s.story, image: url } }))} />
        </div>
        {c.story.steps.map((step, idx) => (
          <div key={idx} className="adm-grid2 adm-content-item">
            <div>
              <label className="adm-flab" htmlFor={`ct-step-title-${idx}`}>Step {idx + 1} title</label>
              <input id={`ct-step-title-${idx}`} className="adm-inp" value={step.title}
                onChange={(e) => setContent((s) => ({
                  ...s, story: { ...s.story, steps: s.story.steps.map((x, i) => i === idx ? { ...x, title: e.target.value } : x) },
                }))} />
            </div>
            <div>
              <label className="adm-flab" htmlFor={`ct-step-body-${idx}`}>Step {idx + 1} body</label>
              <textarea id={`ct-step-body-${idx}`} className="adm-inp" rows={2} value={step.body}
                onChange={(e) => setContent((s) => ({
                  ...s, story: { ...s.story, steps: s.story.steps.map((x, i) => i === idx ? { ...x, body: e.target.value } : x) },
                }))} />
              <button type="button" className="adm-link-btn adm-danger"
                onClick={() => ctx.confirm({
                  title: "Remove step?", body: `"${step.title || "This step"}" will be removed when you save.`,
                  actionLabel: "Remove",
                  onConfirm: () => setContent((s) => ({
                    ...s, story: { ...s.story, steps: s.story.steps.filter((_, i) => i !== idx) },
                  })),
                })}>Remove step</button>
            </div>
          </div>
        ))}
        <button type="button" className="adm-btn2" disabled={offline}
          onClick={() => setContent((s) => ({ ...s, story: { ...s.story, steps: [...s.story.steps, { title: "", body: "" }] } }))}>
          + Add step
        </button>
        <div className="adm-content-preview" aria-label="Story preview">
          <div className="adm-mut" style={{ fontSize: 11, letterSpacing: 2 }}>{c.story.label}</div>
          <b style={{ fontSize: 20 }}>{c.story.title}</b>
          <p className="adm-mut" style={{ margin: "6px 0 0" }}>{c.story.body}</p>
        </div>
      </div>

      <div className="adm-panel">
        {sectionHead("newsletter", "Newsletter", "Homepage signup block copy.")}
        <div className="adm-spacer" />
        <div className="adm-grid2">
          <div>
            <label className="adm-flab" htmlFor="ct-news-label">Label</label>
            <input id="ct-news-label" className="adm-inp" value={c.newsletter.label}
              onChange={(e) => setContent((s) => ({ ...s, newsletter: { ...s.newsletter, label: e.target.value } }))} />
            <label className="adm-flab" htmlFor="ct-news-title">Heading</label>
            <input id="ct-news-title" className="adm-inp" value={c.newsletter.title}
              onChange={(e) => setContent((s) => ({ ...s, newsletter: { ...s.newsletter, title: e.target.value } }))} />
            <label className="adm-flab" htmlFor="ct-news-body">Body</label>
            <textarea id="ct-news-body" className="adm-inp" rows={3} value={c.newsletter.body}
              onChange={(e) => setContent((s) => ({ ...s, newsletter: { ...s.newsletter, body: e.target.value } }))} />
          </div>
          <div>
            <label className="adm-flab" htmlFor="ct-news-btn">Button label</label>
            <input id="ct-news-btn" className="adm-inp" value={c.newsletter.buttonLabel}
              onChange={(e) => setContent((s) => ({ ...s, newsletter: { ...s.newsletter, buttonLabel: e.target.value } }))} />
            <label className="adm-flab" htmlFor="ct-news-ph">Email placeholder</label>
            <input id="ct-news-ph" className="adm-inp" value={c.newsletter.placeholder}
              onChange={(e) => setContent((s) => ({ ...s, newsletter: { ...s.newsletter, placeholder: e.target.value } }))} />
          </div>
        </div>
        <div className="adm-content-preview adm-news-preview" aria-label="Newsletter preview">
          <div className="adm-hero-preview-tag">{c.newsletter.label}</div>
          <b style={{ fontSize: 20 }}>{c.newsletter.title}</b>
          <p style={{ margin: "6px 0 12px", opacity: .85 }}>{c.newsletter.body}</p>
          <span className="adm-news-preview-form">
            <span>{c.newsletter.placeholder}</span>
            <b>{c.newsletter.buttonLabel}</b>
          </span>
        </div>
      </div>

      <div className="adm-panel">
        {sectionHead("footer", "Footer", "Footer tagline, link columns and copyright. Links: one per line, Label | /path.")}
        <div className="adm-spacer" />
        <div className="adm-grid2">
          <div>
            <label className="adm-flab" htmlFor="ct-foot-tag">Tagline</label>
            <input id="ct-foot-tag" className="adm-inp" value={c.footer.tagline}
              onChange={(e) => setContent((s) => ({ ...s, footer: { ...s.footer, tagline: e.target.value } }))} />
          </div>
          <div>
            <label className="adm-flab" htmlFor="ct-foot-copy">Copyright</label>
            <input id="ct-foot-copy" className="adm-inp" value={c.footer.copyright}
              onChange={(e) => setContent((s) => ({ ...s, footer: { ...s.footer, copyright: e.target.value } }))} />
          </div>
        </div>
        {c.footer.columns.map((col, idx) => (
          <div key={idx} className="adm-content-item">
            <label className="adm-flab" htmlFor={`ct-foot-col-${idx}`}>Column title</label>
            <input id={`ct-foot-col-${idx}`} className="adm-inp" value={col.title}
              onChange={(e) => setContent((s) => ({
                ...s, footer: { ...s.footer, columns: s.footer.columns.map((x, i) => i === idx ? { ...x, title: e.target.value } : x) },
              }))} />
            <label className="adm-flab" htmlFor={`ct-foot-links-${idx}`}>Links (Label | /path)</label>
            <textarea id={`ct-foot-links-${idx}`} className="adm-inp" rows={4} value={col.linksText}
              onChange={(e) => setContent((s) => ({
                ...s, footer: { ...s.footer, columns: s.footer.columns.map((x, i) => i === idx ? { ...x, linksText: e.target.value } : x) },
              }))} />
            <button type="button" className="adm-link-btn adm-danger"
              onClick={() => ctx.confirm({
                title: "Remove column?", body: `"${col.title || "This column"}" will be removed when you save.`,
                actionLabel: "Remove",
                onConfirm: () => setContent((s) => ({
                  ...s, footer: { ...s.footer, columns: s.footer.columns.filter((_, i) => i !== idx) },
                })),
              })}>Remove column</button>
          </div>
        ))}
        <button type="button" className="adm-btn2" disabled={offline}
          onClick={() => setContent((s) => ({ ...s, footer: { ...s.footer, columns: [...s.footer.columns, { title: "", linksText: "" }] } }))}>
          + Add column
        </button>
        <div className="adm-content-preview adm-foot-preview" aria-label="Footer preview">
          <div><b>Fabriklo</b><div style={{ opacity: .85 }}>{c.footer.tagline}</div></div>
          {c.footer.columns.map((col, idx) => (
            <div key={idx}>
              <b>{col.title || "Column"}</b>
              {lines(col.linksText).map((line, i) => (
                <div key={i} style={{ opacity: .85 }}>{line.split("|")[0]?.trim()}</div>
              ))}
            </div>
          ))}
          <div style={{ opacity: .7 }}>{c.footer.copyright}</div>
        </div>
      </div>
    </>
  );
}

/* ================= newsletter ================= */
function NewsletterScreen({ ctx }: ScreenProps) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [sending, setSending] = useState("");
  const [sendError, setSendError] = useState("");
  const [sendNotice, setSendNotice] = useState("");
  const { data, error, loading, reload } = useLoad(
    () => adminApi.newsletter({ q: q || undefined, page, limit: 20 }), [q, page]);
  const campaigns = useLoad(() => adminApi.newsletterCampaigns(), []);
  const smtpConfigured = campaigns.data?.smtpConfigured;

  const remove = (n: NewsletterItem) => ctx.confirm({
    title: "Remove subscriber?", body: `${n.email} will be removed from the newsletter list.`, actionLabel: "Remove",
    onConfirm: async () => {
      try { await adminApi.deleteNewsletter(n.id); ctx.toast("Subscriber removed", "ok"); reload(); }
      catch (e) { ctx.toast(errMsg(e), "err"); }
    },
  });

  const send = async (isTest: boolean) => {
    if (!subject.trim()) { setSendError("Campaign subject is required."); return; }
    if (body.trim().length < 3) { setSendError("Campaign body is required."); return; }
    if (isTest && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail.trim())) {
      setSendError("Enter a valid test email address."); return;
    }
    setSendError(""); setSendNotice(""); setSending(isTest ? "test" : "all");
    try {
      const r = await adminApi.sendNewsletterCampaign({
        subject: subject.trim(), body: body.trim(),
        ...(isTest ? { testEmail: testEmail.trim() } : {}),
      });
      if (!r.smtpConfigured) {
        const msg = r.message ?? "Campaign saved as queued — SMTP is not configured, nothing was sent.";
        setSendNotice(msg);
        ctx.toast("Campaign queued — SMTP not configured, nothing sent", "info");
      } else if (r.item.status === "sent" || r.item.status === "partial") {
        ctx.toast(
          `Campaign ${r.item.status}: ${r.item.sentCount ?? 0}/${r.item.recipientCount ?? 0} sent` +
          ((r.item.failedCount ?? 0) > 0 ? `, ${r.item.failedCount} failed` : ""), "ok");
        if (!isTest) { setSubject(""); setBody(""); }
      } else {
        setSendError(r.message ?? r.item.error ?? `Campaign ${r.item.status} — nothing was delivered.`);
        ctx.toast(`Campaign ${r.item.status}`, "err");
      }
      campaigns.reload();
    } catch (e) { setSendError(errMsg(e)); ctx.toast(errMsg(e), "err"); }
    finally { setSending(""); }
  };
  const sendToAll = () => ctx.confirm({
    title: "Send to all subscribers?",
    body: smtpConfigured === false
      ? "SMTP is not configured, so this will be saved as queued and nothing will be sent."
      : `“${subject.trim() || "This campaign"}” will be emailed to every newsletter subscriber now.`,
    actionLabel: smtpConfigured === false ? "Queue campaign" : "Send campaign",
    onConfirm: () => { void send(false); },
  });

  return (
    <>
      <PageHead title="Newsletter" sub={data ? `${data.total.toLocaleString("en-IN")} subscribers` : "Subscribers"}>
        <a className="adm-btn2" href={adminApi.newsletterExportUrl}>Export emails</a>
      </PageHead>
      {smtpConfigured === false ? (
        <div className="adm-banner" role="alert">
          SMTP is not configured — campaigns are saved as <b>queued</b> and nothing is sent
          until SMTP is set up on the server.
        </div>
      ) : null}
      <div className="adm-panel adm-mt">
        <div className="adm-panel-title">Campaign composer</div>
        <div className="adm-panel-sub">Write once, send a test to yourself, then send to all subscribers.</div>
        <div className="adm-spacer" />
        {sendError ? <div className="adm-alert-err" role="alert">{sendError}</div> : null}
        {sendNotice ? <div className="adm-banner" role="status" style={{ marginTop: 0 }}>{sendNotice}</div> : null}
        <label className="adm-flab" htmlFor="nl-subject">Subject</label>
        <input id="nl-subject" className="adm-inp" value={subject} maxLength={200}
          onChange={(e) => setSubject(e.target.value)} placeholder="New drop: Signal Red is here" />
        <label className="adm-flab" htmlFor="nl-body">Body</label>
        <textarea id="nl-body" className="adm-inp" rows={7} value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={"Assalamu alaikum,\n\nOur newest pieces just landed…"} />
        <div className="adm-variant-gen">
          <div>
            <label className="adm-flab" htmlFor="nl-test">Test email</label>
            <input id="nl-test" type="email" className="adm-inp" value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)} placeholder="you@example.com" />
          </div>
          <button type="button" className="adm-btn2" disabled={sending !== ""} onClick={() => void send(true)}>
            {sending === "test" ? "Sending test…" : "Send test"}
          </button>
          <button type="button" className="adm-btn" disabled={sending !== ""} onClick={sendToAll}>
            {sending === "all" ? "Sending…" : smtpConfigured === false ? "Queue campaign" : "Send to all subscribers"}
          </button>
        </div>
      </div>

      <div className="adm-panel-title" style={{ margin: "22px 0 10px" }}>Campaign history</div>
      {campaigns.loading && !campaigns.data ? <Loading />
        : campaigns.error && !campaigns.data ? <ErrorPanel msg={errMsg(campaigns.error)} onRetry={campaigns.reload} />
        : !campaigns.data || campaigns.data.items.length === 0 ? (
          <EmptyState title="No campaigns yet" sub="Sent and queued campaigns will appear here with delivery counts." />
        ) : (
          <DataTable head={["Subject", "Status", "Recipients", "Sent", "Failed", "Date"]}>
            {campaigns.data.items.map((c: NewsletterCampaign) => (
              <tr key={c.id}>
                <td>{c.subject}
                  {c.error ? <div className="adm-mut" style={{ fontSize: 12 }}>{c.error}</div> : null}</td>
                <td><Pill value={c.status} /></td>
                <td>{c.recipientCount ?? 0}</td>
                <td>{c.sentCount ?? 0}</td>
                <td>{c.failedCount ?? 0}</td>
                <td className="adm-mut">{formatDateTime(c.sentAt ?? c.createdAt)}</td>
              </tr>
            ))}
          </DataTable>
        )}

      <div className="adm-panel-title" style={{ margin: "22px 0 4px" }}>Subscribers</div>
      <div className="adm-toolbar">
        <input className="adm-search" value={q} placeholder="Search email…"
          onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search subscribers" />
      </div>
      {loading && !data ? <Loading />
        : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
        : !data || data.items.length === 0 ? <EmptyState title="No subscribers yet" sub="Newsletter sign-ups will appear here." />
        : (
          <>
            <DataTable head={["Email", "Source", "Subscribed", "Status", "Action"]}>
              {data.items.map((n) => (
                <tr key={n.id}>
                  <td>{n.email}</td>
                  <td className="adm-mut">{titleCase(n.source ?? "homepage")}</td>
                  <td className="adm-mut">{formatDate(n.createdAt)}</td>
                  <td><Pill value={n.status ?? "subscribed"} /></td>
                  <td><button type="button" className="adm-link-btn adm-danger" onClick={() => remove(n)}>Remove</button></td>
                </tr>
              ))}
            </DataTable>
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>
        )}
    </>
  );
}

/* ================= settings ================= */
interface SettingField { key: string; label: string; hint: string; kind: "text" | "number" | "switch"; placeholder?: string; width?: number }
const SETTINGS_DEFS: Record<string, { title: string; fields: SettingField[] }> = {
  delivery: {
    title: "Delivery settings",
    fields: [
      { key: "dhakaCharge", label: "Inside Dhaka charge", hint: "24–48 hours delivery", kind: "number", placeholder: "60", width: 130 },
      { key: "outsideCharge", label: "Outside Dhaka charge", hint: "3–5 days delivery", kind: "number", placeholder: "120", width: 130 },
      { key: "freeAbove", label: "Free delivery above", hint: "Order value threshold", kind: "number", placeholder: "3000", width: 130 },
      { key: "cod", label: "Cash on Delivery", hint: "Allow COD orders", kind: "switch" },
    ],
  },
  payment: {
    title: "Payment settings",
    fields: [
      { key: "cod", label: "Cash on Delivery", hint: "Pay when the order arrives", kind: "switch" },
      { key: "bkash", label: "bKash", hint: "Mobile banking payment", kind: "switch" },
      { key: "card", label: "Card payment", hint: "SSLCommerz gateway", kind: "switch" },
      { key: "advanceOutside", label: "Advance for outside Dhaka", hint: "Delivery charge in advance", kind: "switch" },
    ],
  },
  store: {
    title: "Store settings",
    fields: [
      { key: "name", label: "Store name", hint: "Shown across the website", kind: "text", placeholder: "Fabriklo", width: 220 },
      { key: "tagline", label: "Tagline", hint: "Brand line", kind: "text", placeholder: "Not for everyone. Always for you!", width: 320 },
      { key: "supportPhone", label: "Support phone", hint: "Customer support", kind: "text", placeholder: "01XXX-XXXXXX", width: 220 },
      { key: "maintenance", label: "Maintenance mode", hint: "Temporarily close the store", kind: "switch" },
    ],
  },
};

function SettingsScreen({ ctx, group }: { ctx: Ctx; group: string }) {
  const def = SETTINGS_DEFS[group];
  const [values, setValues] = useState<SettingsValues>({});
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useLoad(async () => {
    const r = await adminApi.settings(group);
    setValues(r.values ?? {});
    return r.values;
  }, [group]);

  const knownKeys = new Set(def.fields.map((f) => f.key));
  const extraKeys = Object.keys(values).filter((k) => !knownKeys.has(k));

  const save = async () => {
    setBusy(true);
    try {
      const r = await adminApi.saveSettings(group, values);
      setValues(r.values ?? values);
      ctx.toast("Settings saved", "ok");
    } catch (e) { ctx.toast(errMsg(e), "err"); } finally { setBusy(false); }
  };

  const renderField = (f: SettingField) => (
    <div key={f.key} className="adm-setting-row">
      <div>
        <b style={{ fontSize: 13.5 }}>{f.label}</b>
        <div className="adm-mut" style={{ fontSize: 12 }}>{f.hint}</div>
      </div>
      {f.kind === "switch" ? (
        <Switch label={f.label} on={Boolean(values[f.key])}
          onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
      ) : (
        <input className="adm-inp" style={{ width: f.width ?? 220, maxWidth: "55vw" }}
          inputMode={f.kind === "number" ? "numeric" : undefined}
          value={String(values[f.key] ?? "")} placeholder={f.placeholder}
          onChange={(e) => setValues((s) => ({
            ...s, [f.key]: f.kind === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value,
          }))}
          aria-label={f.label} />
      )}
    </div>
  );

  return (
    <>
      <PageHead title={def.title} sub="Store configuration" />
      {loading && !data ? <div className="adm-mt"><Loading /></div>
        : error && !data ? <div className="adm-mt"><ErrorPanel msg={errMsg(error)} onRetry={reload} /></div>
        : (
          <div className="adm-panel adm-mt" style={{ maxWidth: 760 }}>
            {def.fields.map(renderField)}
            {extraKeys.map((k) => renderField({
              key: k, label: titleCase(k), hint: "Saved setting",
              kind: typeof values[k] === "boolean" ? "switch" : typeof values[k] === "number" ? "number" : "text",
              width: 260,
            }))}
            <div className="adm-spacer" />
            <button type="button" className="adm-btn" disabled={busy} onClick={save}>
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        )}
    </>
  );
}

/* ================= roles ================= */
const ADMIN_ROLES = ["Super Admin", "Manager", "Staff", "Editor"];
function RolesScreen({ ctx }: ScreenProps) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "", password: "", adminRole: "Staff" });
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useLoad(() => adminApi.roles(), []);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { ctx.toast("Name is required", "err"); return; }
    if (!form.phone.trim() && !form.email.trim()) { ctx.toast("Phone or email is required", "err"); return; }
    if (form.password.length < 6) { ctx.toast("Password must be at least 6 characters", "err"); return; }
    setBusy(true);
    try {
      await adminApi.createRole({ ...form, name: form.name.trim() });
      ctx.toast("Admin invited", "ok");
      setForm({ name: "", phone: "", email: "", password: "", adminRole: "Staff" });
      setShowForm(false); reload();
    } catch (err) { ctx.toast(errMsg(err), "err"); } finally { setBusy(false); }
  };
  const changeRole = async (u: AdminRoleUser, adminRole: string) => {
    try { await adminApi.updateRole(u.id, { adminRole }); ctx.toast(`${u.name} is now ${adminRole}`, "ok"); reload(); }
    catch (e) { ctx.toast(errMsg(e), "err"); reload(); }
  };
  const remove = (u: AdminRoleUser) => ctx.confirm({
    title: "Remove admin?", body: `${u.name} will lose admin access.`, actionLabel: "Remove",
    onConfirm: async () => {
      try { await adminApi.deleteRole(u.id); ctx.toast("Admin removed", "ok"); reload(); }
      catch (e) { ctx.toast(errMsg(e), "err"); }
    },
  });

  return (
    <>
      <PageHead title="Roles & admins" sub="Team access and permissions">
        <button type="button" className="adm-btn" onClick={() => setShowForm((s) => !s)}>+ Invite admin</button>
      </PageHead>
      {showForm ? (
        <form className="adm-panel adm-mt" onSubmit={invite}>
          <div className="adm-panel-title">Invite admin</div>
          <div className="adm-spacer" />
          <div className="adm-grid2">
            <div>
              <label className="adm-flab" htmlFor="role-name">Full name</label>
              <input id="role-name" className="adm-inp" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Store Manager" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="role-role">Role</label>
              <select id="role-role" className="adm-inp" value={form.adminRole} onChange={(e) => set("adminRole", e.target.value)}>
                {ADMIN_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="adm-flab" htmlFor="role-phone">Phone</label>
              <input id="role-phone" className="adm-inp" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="01XXXXXXXXX" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="role-email">Email</label>
              <input id="role-email" className="adm-inp" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="admin@fabriklo.com" />
            </div>
            <div>
              <label className="adm-flab" htmlFor="role-pw">Temporary password</label>
              <input id="role-pw" type="password" className="adm-inp" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="••••••••" />
            </div>
          </div>
          <div className="adm-head-actions">
            <button type="submit" className="adm-btn" disabled={busy}>{busy ? "Inviting…" : "Invite admin"}</button>
            <button type="button" className="adm-btn2" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      ) : null}
      <div className="adm-mt">
        {loading && !data ? <Loading />
          : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
          : !data || data.items.length === 0 ? <EmptyState title="No admins yet" sub="Invite your team to help run the store." />
          : (
            <DataTable head={["Admin", "Role", "Last active", "Status", "Action"]}>
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="adm-thumb" style={{ background: "#171544" }}>{(u.name || "?").charAt(0)}</span>
                    {u.name}
                    {u.email ? <><br /><span className="adm-mut" style={{ fontSize: 12 }}>{u.email}</span></> : null}
                  </td>
                  <td>
                    <select className="adm-inp" style={{ margin: 0, width: 150, padding: "8px 10px" }}
                      value={u.adminRole ?? "Staff"} aria-label={`${u.name} role`}
                      onChange={(e) => changeRole(u, e.target.value)}>
                      {ADMIN_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                      {u.adminRole && !ADMIN_ROLES.includes(u.adminRole) ? <option value={u.adminRole}>{u.adminRole}</option> : null}
                    </select>
                  </td>
                  <td className="adm-mut">{(u.lastActiveAt ?? u.lastActive) ? formatDateTime(u.lastActiveAt ?? u.lastActive) : "—"}</td>
                  <td><Pill value="active" /></td>
                  <td>
                    {u.id === ctx.user.id
                      ? <span className="adm-mut">—</span>
                      : <button type="button" className="adm-link-btn adm-danger" onClick={() => remove(u)}>Remove</button>}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
      </div>
    </>
  );
}

/* ================= profile ================= */
function ProfileScreen({ ctx }: ScreenProps) {
  const [name, setName] = useState(ctx.user.name);
  const [email, setEmail] = useState(ctx.user.email ?? "");
  const [phone, setPhone] = useState(ctx.user.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwBusy, setPwBusy] = useState(false);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { ctx.toast("Name is required", "err"); return; }
    setBusy(true);
    try {
      const { user } = await authApi.updateProfile({
        name: name.trim(), email: email.trim() || null, phone: phone.trim() || null,
      });
      cacheUser(user);
      ctx.toast("Profile saved", "ok");
    } catch (err) { ctx.toast(errMsg(err), "err"); } finally { setBusy(false); }
  };
  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!pw.current) { ctx.toast("Enter your current password", "err"); return; }
    if (pw.next.length < 6) { ctx.toast("New password must be at least 6 characters", "err"); return; }
    if (pw.next !== pw.confirm) { ctx.toast("New passwords do not match", "err"); return; }
    setPwBusy(true);
    try {
      await authApi.changePassword(pw.current, pw.next);
      setPw({ current: "", next: "", confirm: "" });
      ctx.toast("Password changed", "ok");
    } catch (err) { ctx.toast(errMsg(err), "err"); } finally { setPwBusy(false); }
  };

  return (
    <>
      <PageHead title="Admin profile" sub="Your account and security" />
      <div className="adm-grid2 adm-mt">
        <div className="adm-panel">
          <span className="adm-av adm-profile-av">{(ctx.user.name || "A").charAt(0).toUpperCase()}</span>
          <div className="adm-h1" style={{ fontSize: 22, margin: "16px 0 4px" }}>{ctx.user.name}</div>
          <div className="adm-sub">{ctx.adminRole} · Fabriklo</div>
          <div className="adm-kv">
            {ctx.user.phone}<br />
            {ctx.user.email ?? "No email set"}<br />
            {ctx.user.phoneVerified ? "Phone verified" : "Phone not verified"}
          </div>
        </div>
        <div className="adm-grid-main">
          <form className="adm-panel" onSubmit={saveProfile}>
            <div className="adm-panel-title">Profile details</div>
            <div className="adm-spacer" />
            <label className="adm-flab" htmlFor="pr-name">Full name</label>
            <input id="pr-name" className="adm-inp" value={name} onChange={(e) => setName(e.target.value)} />
            <label className="adm-flab" htmlFor="pr-email">Email</label>
            <input id="pr-email" className="adm-inp" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@fabriklo.com" />
            <label className="adm-flab" htmlFor="pr-phone">Phone</label>
            <input id="pr-phone" className="adm-inp" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" />
            <button type="submit" className="adm-btn" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
          </form>
          <form className="adm-panel" onSubmit={changePassword}>
            <div className="adm-panel-title">Change password</div>
            <div className="adm-spacer" />
            <label className="adm-flab" htmlFor="pr-cur">Current password</label>
            <input id="pr-cur" type="password" className="adm-inp" value={pw.current} autoComplete="current-password"
              onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))} placeholder="••••••••••" />
            <label className="adm-flab" htmlFor="pr-new">New password</label>
            <input id="pr-new" type="password" className="adm-inp" value={pw.next} autoComplete="new-password"
              onChange={(e) => setPw((s) => ({ ...s, next: e.target.value }))} placeholder="••••••••••" />
            <label className="adm-flab" htmlFor="pr-conf">Confirm new password</label>
            <input id="pr-conf" type="password" className="adm-inp" value={pw.confirm} autoComplete="new-password"
              onChange={(e) => setPw((s) => ({ ...s, confirm: e.target.value }))} placeholder="••••••••••" />
            <button type="submit" className="adm-btn" disabled={pwBusy}>{pwBusy ? "Changing…" : "Change password"}</button>
          </form>
        </div>
      </div>
    </>
  );
}

/* ================= notifications & audit ================= */
function NotificationsScreen({ ctx }: ScreenProps) {
  const { data, error, loading, reload } = useLoad(() => adminApi.notifications(), []);
  const markAll = async () => {
    try {
      await adminApi.readAllNotifications();
      ctx.markLiveRead();
      ctx.toast("All notifications marked read", "ok");
      reload();
    } catch (e) { ctx.toast(errMsg(e), "err"); }
  };
  // Live SSE alerts prepend instantly, ahead of the fetched list (deduped by id).
  const fetchedIds = new Set((data?.items ?? []).map((n) => n.id));
  const items: AdminNotification[] = [
    ...ctx.liveNotifications.filter((n) => !fetchedIds.has(n.id)),
    ...(data?.items ?? []),
  ];
  const unreadNow = items.filter((n) => !n.read).length;
  return (
    <>
      <PageHead title="Notifications" sub="Store activity alerts">
        <button type="button" className="adm-btn2" disabled={unreadNow === 0} onClick={markAll}>Mark all read</button>
      </PageHead>
      <div className="adm-mt">
        {loading && !data && items.length === 0 ? <Loading />
          : error && !data && items.length === 0 ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
          : items.length === 0 ? <EmptyState title="No notifications" sub="Store activity alerts will appear here." />
          : (
            <div className="adm-panel">
              {items.map((n: AdminNotification) => (
                <Link key={n.id} href={notificationHref(n)} className="adm-list-row adm-notif-row"
                  onClick={() => { if (!n.read) ctx.markOneRead(n.id); }}
                  aria-label={`${n.title} — open`}>
                  <div>
                    <b style={{ fontSize: 13.5 }}>{n.title}</b>
                    <div className="adm-mut" style={{ fontSize: 12 }}>
                      {n.body ? `${n.body} · ` : ""}{formatDateTime(n.createdAt)}
                    </div>
                  </div>
                  <span style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                    <span className={n.read ? "adm-pill" : "adm-pill adm-pill-red"}>{n.read ? "Read" : "Unread"}</span>
                    <span className="adm-mut" aria-hidden="true">›</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
      </div>
    </>
  );
}

function AuditScreen() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad(() => adminApi.audit(page), [page]);
  return (
    <>
      <PageHead title="Audit log" sub="Every admin action, recorded" />
      <div className="adm-mt">
        {loading && !data ? <Loading />
          : error && !data ? <ErrorPanel msg={errMsg(error)} onRetry={reload} />
          : !data || data.items.length === 0 ? <EmptyState title="No audit entries yet" sub="Admin actions will be recorded here." />
          : (
            <>
              <DataTable head={["Time", "Admin", "Action", "Details"]}>
                {data.items.map((a: AuditItem) => (
                  <tr key={a.id}>
                    <td className="adm-mut">{formatDateTime(a.createdAt)}</td>
                    <td>{a.adminName ?? "—"}</td>
                    <td>{titleCase(a.action)}</td>
                    <td className="adm-mut">{a.details ?? "—"}</td>
                  </tr>
                ))}
              </DataTable>
              <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
            </>
          )}
      </div>
    </>
  );
}

/* ================= root ================= */
function AdminAppInner({ screen, id }: { screen: string; id?: string }) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [unread, setUnread] = useState(0);
  const [liveNotifications, setLiveNotifications] = useState<AdminNotification[]>([]);
  const [liveTick, setLiveTick] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const soundRef = useRef(true);
  const seenLiveIds = useRef<Set<string>>(new Set());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmReq, setConfirmReq] = useState<ConfirmReq | null>(null);
  const toastId = useRef(0);

  const toast = useCallback((msg: string, kind: Toast["kind"] = "info") => {
    const tid = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id: tid, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== tid)), 4200);
  }, []);
  const confirm = useCallback((req: ConfirmReq) => setConfirmReq(req), []);
  const go = useCallback((href: string) => router.push(href), [router]);

  useEffect(() => {
    let alive = true;
    authApi.me()
      .then(({ user: u }) => {
        if (!alive) return;
        if (u.role === "admin") {
          setUser(u);
          if (screen === "login") router.replace("/admin");
        } else if (screen !== "login") {
          router.replace("/admin/login");
        }
      })
      .catch(() => {
        if (alive && screen !== "login") router.replace("/admin/login");
      })
      .finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, [screen, router]);

  // Sound preference (persisted). Default on; browsers may still block the
  // first beep until the admin has clicked somewhere — that is expected.
  useEffect(() => {
    const saved = window.localStorage.getItem("fabriklo_admin_sound");
    if (saved !== null) { setSoundOn(saved === "1"); soundRef.current = saved === "1"; }
  }, []);
  const toggleSound = useCallback(() => {
    setSoundOn((prev) => {
      const next = !prev;
      soundRef.current = next;
      window.localStorage.setItem("fabriklo_admin_sound", next ? "1" : "0");
      return next;
    });
  }, []);
  const markLiveRead = useCallback(() => {
    setLiveNotifications((list) => list.map((n) => ({ ...n, read: true })));
  }, []);
  const markOneRead = useCallback((id: string) => {
    setLiveNotifications((list) => list.map((n) => n.id === id ? { ...n, read: true } : n));
    setUnread((u) => Math.max(0, u - 1));
    adminApi.readNotification(id).catch(() => { /* navigation still happens */ });
  }, []);
  const markAllRead = useCallback(async () => {
    await adminApi.readAllNotifications();
    markLiveRead();
    setUnread(0);
  }, [markLiveRead]);

  // Real-time order alerts: SSE stream (cookie auth) with polling fallback.
  // EventSource reconnects automatically (server sends retry: 3000); while it
  // is down we poll the unread-count endpoint every 15s so the bell stays true.
  useEffect(() => {
    if (!user || screen === "login") return;
    let alive = true;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const refreshUnread = () => {
      adminApi.notificationsUnread()
        .then((r) => { if (alive) setUnread(r.unread); })
        .catch(() => { /* count is best-effort */ });
    };
    const startPolling = () => {
      if (pollTimer) return;
      refreshUnread();
      pollTimer = setInterval(refreshUnread, 15000);
    };
    const stopPolling = () => {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    };
    const playBeep = () => {
      if (!soundRef.current) return;
      try {
        const AC = window.AudioContext
          ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        const ctxAudio = new AC();
        const osc = ctxAudio.createOscillator();
        const gain = ctxAudio.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.12, ctxAudio.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctxAudio.currentTime + 0.45);
        osc.connect(gain).connect(ctxAudio.destination);
        osc.start();
        osc.stop(ctxAudio.currentTime + 0.5);
        osc.onended = () => { void ctxAudio.close(); };
      } catch { /* sound is optional */ }
    };

    refreshUnread();
    const source = new EventSource(NOTIFICATIONS_STREAM_URL, { withCredentials: true });
    source.addEventListener("open", stopPolling);
    source.addEventListener("connected", (ev) => {
      stopPolling();
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { unread?: number };
        if (alive && typeof data.unread === "number") setUnread(data.unread);
      } catch { /* ignore */ }
    });
    source.addEventListener("notification", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as LiveNotificationEvent;
        const n = data.notification;
        if (!n || seenLiveIds.current.has(n.id)) return;
        seenLiveIds.current.add(n.id);
        if (!alive) return;
        setLiveNotifications((list) => [n, ...list].slice(0, 50));
        setLiveTick((t) => t + 1);
        // Badge: trust the server count when sent, else increment locally.
        if (typeof data.unread === "number") {
          // Server count is stored rows only; keep derived alerts by taking the max path:
          setUnread((prev) => Math.max(prev + 1, data.unread as number));
        } else {
          setUnread((prev) => prev + 1);
        }
        toast(
          data.order
            ? `New order #${data.order.orderCode} — ${data.order.customerName} · ${formatTaka(data.order.total)}`
            : n.title,
          "ok",
        );
        playBeep();
      } catch { /* ignore malformed frames */ }
    });
    source.onerror = () => { startPolling(); };
    return () => {
      alive = false;
      stopPolling();
      source.close();
    };
  }, [user, screen, toast]);

  const overlays = (
    <>
      <div className="adm-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`adm-toast${t.kind === "err" ? " adm-toast-err" : t.kind === "ok" ? " adm-toast-ok" : ""}`}>
            {t.msg}
          </div>
        ))}
      </div>
      {confirmReq ? (
        <div className="adm-modal-back" role="dialog" aria-modal="true" aria-label={confirmReq.title}>
          <div className="adm-modal">
            <div className="adm-modal-title">{confirmReq.title}</div>
            <div className="adm-modal-body">{confirmReq.body}</div>
            <div className="adm-modal-actions">
              <button type="button" className="adm-btn2" onClick={() => setConfirmReq(null)}>Cancel</button>
              <button type="button" className="adm-btn" onClick={() => { const fn = confirmReq.onConfirm; setConfirmReq(null); fn(); }}>
                {confirmReq.actionLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );

  if (screen === "login") {
    return (
      <>
        {checking || user
          ? <div className="adm-login-wrap"><div className="adm-loading">Checking your session…</div></div>
          : <LoginScreen toast={toast} />}
        {overlays}
      </>
    );
  }

  if (checking || !user) {
    return (
      <div className="adm-shell">
        <main className="adm-main"><Loading /></main>
        {overlays}
      </div>
    );
  }

  const adminRole = (user as AuthUser & { adminRole?: string }).adminRole ?? "Super Admin";
  const ctx: Ctx = { user, adminRole, toast, confirm, go, liveNotifications, liveTick, markLiveRead, markOneRead };
  const props: ScreenProps = { ctx, id };

  let content: ReactNode;
  switch (screen) {
    case "dashboard": content = <DashboardScreen {...props} />; break;
    case "products": content = <ProductsScreen {...props} />; break;
    case "product-new": case "product-edit": content = <ProductFormScreen {...props} />; break;
    case "categories": content = <CategoriesScreen {...props} />; break;
    case "orders": content = <OrdersScreen />; break;
    case "order-details": content = <OrderDetailsScreen {...props} />; break;
    case "customers": content = <CustomersScreen />; break;
    case "customer-details": content = <CustomerDetailsScreen {...props} />; break;
    case "inventory": content = <InventoryScreen {...props} />; break;
    case "returns": content = <ReturnsScreen />; break;
    case "return-details": content = <ReturnDetailsScreen {...props} />; break;
    case "coupons": content = <CouponsScreen {...props} />; break;
    case "reviews": content = <ReviewsScreen {...props} />; break;
    case "blog": content = <BlogScreen {...props} />; break;
    case "blog-new": case "blog-edit": content = <BlogFormScreen {...props} />; break;
    case "media": content = <MediaScreen {...props} />; break;
    case "newsletter": content = <NewsletterScreen {...props} />; break;
    case "hero": content = <HeroScreen {...props} />; break;
    case "content": content = <ContentScreen {...props} />; break;
    case "reports": content = <ReportsScreen />; break;
    case "settings-delivery": content = <SettingsScreen ctx={ctx} group="delivery" />; break;
    case "settings-payment": content = <SettingsScreen ctx={ctx} group="payment" />; break;
    case "settings-store": content = <SettingsScreen ctx={ctx} group="store" />; break;
    case "roles": content = <RolesScreen {...props} />; break;
    case "profile": content = <ProfileScreen {...props} />; break;
    case "notifications": content = <NotificationsScreen {...props} />; break;
    case "audit": content = <AuditScreen />; break;
    case "states": content = <StatesScreen />; break;
    default: content = <DashboardScreen {...props} />;
  }

  return (
    <>
      <Shell ctx={ctx} screen={screen} unread={unread} soundOn={soundOn} onToggleSound={toggleSound} onMarkAllRead={markAllRead}>{content}</Shell>
      {overlays}
    </>
  );
}

export default function AdminApp({ screen, id }: { screen: string; id?: string }) {
  return (
    <Suspense fallback={<div className="adm-shell"><main className="adm-main"><Loading /></main></div>}>
      <AdminAppInner screen={screen} id={id} />
    </Suspense>
  );
}
