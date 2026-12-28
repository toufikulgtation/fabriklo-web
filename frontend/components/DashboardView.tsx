"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { byId, findProduct, formatTaka } from "@/lib/catalog";
import { useProducts } from "@/lib/use-storefront";
import {
  bagCount, readAddress, readOrders, readProfile, readUser, readWishlist,
  writeAddress, writeProfile, type Address, type FabrikloUser, type Profile, type StoredOrder,
} from "@/lib/store";
import SiteChrome from "./SiteChrome";
import { authApi, cacheUser, clearCachedUser, type AuthUser } from "@/lib/auth";
import ProductCard from "./ProductCard";
import { animateAddToBag } from "@/lib/fly-to-bag";
import ReturnsPanel from "./ReturnsPanel";
import RecentlyViewed from "./RecentlyViewed";
import { OrderTimeline } from "./OrderViews";

type Tab = "overview" | "orders" | "returns" | "profile" | "address" | "wishlist" | "security" | "notifications" | "settings";
type AddrBook = Address & { id: string; isDefault?: boolean };

const TABS: Array<[Tab, string, string]> = [
  ["overview", "Overview", "◎"], ["orders", "My Orders", "▦"], ["returns", "Returns & Exchange", "↩"], ["profile", "Profile", "◉"],
  ["address", "Address Book", "⌂"], ["wishlist", "Wishlist", "♡"], ["security", "Security", "⬢"],
  ["notifications", "Notifications", "♪"], ["settings", "Settings", "⚙"],
];
const AVATAR_COLOURS = ["#b71e48", "#171544", "#0a624a", "#ef3f37", "#2b3a67"];

function load<T>(key: string, fallback: T): T {
  try { const r = localStorage.getItem(key); return r ? (JSON.parse(r) as T) : fallback; } catch { return fallback; }
}
function save(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }
const dateFmt = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const statusTone = (s: string) => /deliver/i.test(s) ? "green" : /cancel|return/i.test(s) ? "red" : /way|ship|pack|stitch/i.test(s) ? "mint" : "navy";

export default function DashboardView() {
  const { products } = useProducts();
  const router = useRouter();
  const [user, setUser] = useState<FabrikloUser | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [orders, setOrders] = useState<StoredOrder[]>([]);
  const [profile, setProfile] = useState<Profile>({ name: "", email: "", phone: "" });
  const [addresses, setAddresses] = useState<AddrBook[]>([]);
  const [addrForm, setAddrForm] = useState<AddrBook | null>(null);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [bag, setBag] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [orderFilter, setOrderFilter] = useState("All");
  const [invoice, setInvoice] = useState<StoredOrder | null>(null);
  const [avatarColour, setAvatarColour] = useState(AVATAR_COLOURS[0]);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [notif, setNotif] = useState({ orders: true, delivery: true, offers: false, newDrops: true, email: true, sms: true });
  const [settings, setSettings] = useState({ language: "English", currency: "BDT (৳)", size: "M", compact: false });

  useEffect(() => {
    const local = readUser();
    if (local) { setUser(local); setProfile(readProfile(local)); }
    setOrders(readOrders()); setWishlist(readWishlist()); setBag(bagCount());
    setAvatarColour(load("fabriklo_avatar_colour", AVATAR_COLOURS[0]));
    setNotif(load("fabriklo_notif_v1", notif));
    setSettings(load("fabriklo_settings_v1", settings));
    const book = load<AddrBook[]>("fabriklo_addresses_v1", []);
    const single = readAddress();
    setAddresses(book.length ? book : single.address ? [{ ...single, id: "addr-default", isDefault: true }] : []);
    const q = new URLSearchParams(window.location.search).get("tab") as Tab | null;
    if (q && TABS.some(([k]) => k === q)) setTab(q);
    const onStore = () => { setBag(bagCount()); setWishlist(readWishlist()); };
    window.addEventListener("fabriklo-store", onStore);

    authApi.me().then(({ user: u }) => {
      cacheUser(u); setAuthUser(u);
      setUser({ name: u.name, id: u.email ?? u.phone });
      setProfile({ name: u.name, email: u.email ?? "", phone: u.phone });
      if (u.address) setAddresses((prev) => prev.length ? prev : [{
        id: "addr-default", isDefault: true, label: u.addressLabel ?? "Home",
        name: u.addressName ?? u.name, phone: u.addressPhone ?? u.phone,
        zone: u.addressZone ?? "dhaka", address: u.address as string,
      }]);
      return authApi.myOrders();
    }).then((r) => {
      if (!r?.orders?.length) return;
      const mapped = (r.orders as Array<Record<string, any>>).map((o) => ({
        orderId: o.orderCode, name: o.customerName, phone: o.phone, address: o.address,
        zone: o.zone, payment: o.paymentMethod, total: o.total,
        items: (o.items ?? []).map((i: any) => ({ id: i.productId, size: i.size, qty: i.qty, variantId: i.variantId ?? undefined, colour: i.colour ?? undefined, price: i.price })),
        placedAt: o.createdAt, status: String(o.status).charAt(0) + String(o.status).slice(1).toLowerCase(),
      })) as StoredOrder[];
      setOrders((prev) => [...mapped, ...prev.filter((x) => !mapped.some((m) => m.orderId === x.orderId))]
        .sort((a, b) => +new Date(b.placedAt) - +new Date(a.placedAt)));
    }).catch(() => { if (!local) router.replace("/account"); });
    return () => window.removeEventListener("fabriklo-store", onStore);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const stats = useMemo(() => ({
    orders: orders.length,
    spent: orders.filter((o) => !/cancel/i.test(o.status)).reduce((s, o) => s + o.total, 0),
    active: orders.filter((o) => !/deliver|cancel/i.test(o.status)).length,
    pieces: orders.reduce((s, o) => s + o.items.reduce((a, i) => a + i.qty, 0), 0),
  }), [orders]);
  const recentIds = useMemo(() => {
    const ids = [...orders.flatMap((o) => o.items.map((i) => i.id)), ...wishlist];
    const uniq = [...new Set(ids)].filter((id) => products.some((p) => p.id === id) || findProduct(id));
    return (uniq.length ? uniq : products.map((p) => p.id)).slice(0, 4);
  }, [orders, wishlist, products]);

  if (!user) return (
    <SiteChrome><section className="wrap pg-section"><div className="pg-empty">
      <img src="/images/fabriklo-asset-091867.png" alt="" />
      <h2 className="display">Opening your dashboard…</h2><p>Stitching your account together.</p>
    </div></section></SiteChrome>
  );

  const first = (profile.name || user.name).split(" ")[0];
  const go = (t: Tab) => { setTab(t); setMsg(null); window.history.replaceState(null, "", `/dashboard?tab=${t}`); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const signOut = async () => { await authApi.logout().catch(() => {}); clearCachedUser(); router.push("/account"); };
  const reorder = async (o: StoredOrder, e: React.MouseEvent<HTMLButtonElement>) => {
    const card = e.currentTarget.closest("article, .db-order, li") ?? e.currentTarget;
    await animateAddToBag(
      o.items.map((i) => ({
        id: i.id, size: i.size, qty: i.qty,
        sourceEl: card.querySelector("img") ?? e.currentTarget,
        imgSrc: findProduct(i.id)?.img,
        addOptions: { variantId: i.variantId, colour: i.colour, price: i.price },
      })),
      { button: e.currentTarget, toastLabel: `${o.items.length} piece(s) from ${o.orderId}` }
    );
    setBag(bagCount());
    setMsg(`Added ${o.items.length} piece(s) from ${o.orderId} back to your bag.`);
  };
  const persistAddresses = (list: AddrBook[]) => {
    setAddresses(list); save("fabriklo_addresses_v1", list);
    const d = list.find((a) => a.isDefault) ?? list[0];
    if (d) writeAddress(d);
  };
  const syncDefault = async (a: AddrBook) => {
    try { await authApi.updateProfile({ addressLabel: a.label, addressName: a.name, addressPhone: a.phone, addressZone: a.zone, address: a.address }); } catch { /* local saved */ }
  };
  const filteredOrders = orders.filter((o) => orderFilter === "All" ||
    (orderFilter === "Active" ? !/deliver|cancel/i.test(o.status) :
     orderFilter === "Delivered" ? /deliver/i.test(o.status) : /cancel|return/i.test(o.status)));

  const orderCard = (o: StoredOrder, compact = false) => (
    <article className="db-order" key={o.orderId}>
      <div className="db-order-top">
        <div>
          <span className="db-order-code">{o.orderId}</span>
          <h3>{o.items.reduce((s, i) => s + i.qty, 0)} piece(s) · {dateFmt(o.placedAt)}</h3>
          <p>{o.payment === "cod" ? "Cash on Delivery" : o.payment} · {o.zone === "dhaka" ? "Inside Dhaka" : "Outside Dhaka"}</p>
        </div>
        <div className="db-order-total"><span className={`db-chip ${statusTone(o.status)}`}>{o.status}</span><b>{formatTaka(o.total)}</b></div>
      </div>
      {!compact && <OrderTimeline status={o.status} />}
      <div className="db-order-items">
        {o.items.map((it) => { const p = findProduct(it.id) ?? byId(it.id); return (
          <Link href={`/products/${p.id}`} className="db-order-item" key={`${it.id}-${it.size}`}>
            <span style={{ background: p.colourHex }}><img src={p.img} alt={p.name} /></span>
            <span><b>{p.name}</b><small>Size {it.size} × {it.qty}</small></span>
            <b>{formatTaka(p.price * it.qty)}</b>
          </Link>); })}
      </div>
      <div className="db-order-actions">
        <Link className="db-btn navy" href={`/track-order?code=${encodeURIComponent(o.orderId)}`}>Track order</Link>
        <button type="button" className="db-btn ghost" onClick={(e) => void reorder(o, e)}>Reorder</button>
        <button type="button" className="db-btn ghost" onClick={() => setInvoice(o)}>Invoice</button>
      </div>
    </article>
  );

  return (
    <SiteChrome>
      <section className="db-shell">
        <div className="wrap">
          {/* Greeting header */}
          <section className="db-hero" aria-label="Account greeting">
            <div className="db-hero-user">
              <div className="db-avatar" style={{ background: avatarColour }}>{first.charAt(0).toUpperCase()}
                {authUser?.phoneVerified && <span className="db-verified" title="Phone verified">✓</span>}
              </div>
              <div>
                <span className="db-kicker">My Fabriklo · {authUser?.role === "admin" ? "Admin" : "Member"}</span>
                <h1 className="display">Hello, {first}.</h1>
                <p>{user.id}{profile.phone && user.id !== profile.phone ? ` · ${profile.phone}` : ""}
                  {authUser?.phoneVerified ? " · Phone verified" : ""}</p>
              </div>
            </div>
            <div className="db-hero-actions">
              <Link href="/shop" className="db-btn red">Shop new drop</Link>
              <Link href="/cart" className="db-btn cream">My bag{bag ? ` (${bag})` : ""}</Link>
            </div>
            <div className="db-stitch" aria-hidden="true" />
          </section>

          {/* Stats */}
          <div className="db-stats">
            {[
              ["Total orders", String(stats.orders), "▦", () => go("orders")],
              ["Active orders", String(stats.active), "➤", () => go("orders")],
              ["Total spent", formatTaka(stats.spent), "৳", () => go("orders")],
              ["Pieces owned", String(stats.pieces), "✂", () => go("orders")],
              ["Wishlist", String(wishlist.length), "♡", () => go("wishlist")],
              ["In your bag", String(bag), "▣", () => router.push("/cart")],
            ].map(([label, value, icon, fn]: any) => (
              <button type="button" className="db-stat" key={label} onClick={fn}>
                <span className="db-stat-icon" aria-hidden="true">{icon}</span>
                <b>{value}</b><small>{label}</small>
              </button>
            ))}
          </div>

          <div className="db-layout">
            <aside className="db-side">
              <nav aria-label="Account dashboard">
                {TABS.map(([key, label, icon]) => (
                  <button key={key} type="button" className={tab === key ? "on" : undefined}
                    aria-current={tab === key ? "page" : undefined} onClick={() => go(key)}>
                    <span aria-hidden="true">{icon}</span>{label}
                    {key === "orders" && stats.active > 0 && <em>{stats.active}</em>}
                    {key === "wishlist" && wishlist.length > 0 && <em>{wishlist.length}</em>}
                  </button>
                ))}
              </nav>
              <div className="db-promo">
                <span>Member stitch</span><b>Easy exchange</b>
                <p>Wrong size or colour? Request an exchange within 7 days of delivery.</p>
                <button type="button" onClick={() => go("returns")}>
                  Returns &amp; exchange →
                </button>
              </div>
              <button type="button" className="db-signout" onClick={signOut}>Sign out</button>
            </aside>

            <main className="db-main">
              {msg && <p className="db-msg" role="status">{msg}</p>}

              {tab === "overview" && (<>
                <div className="db-quick">
                  {[["Track an order", "/track-order"], ["Fit Room", "/fit-room"], ["Categories", "/categories"],
                    ["Lookbook", "/lookbook"], ["Size guide", "/size-guide"], ["Help / FAQ", "/faq"]].map(([l, h]) => (
                    <Link key={h} href={h}>{l}<span>→</span></Link>))}
                </div>
                <section className="db-card">
                  <div className="db-card-head"><h2>Latest order</h2>
                    {orders.length > 0 && <button type="button" onClick={() => go("orders")}>View all →</button>}</div>
                  {orders.length ? orderCard(orders[0]) : (
                    <div className="db-empty">
                      <img src="/images/fabriklo-asset-091867.png" alt="" />
                      <h3 className="display">No orders yet</h3>
                      <p>Your first drop is waiting. When you order, live tracking, invoices and reorder will live right here.</p>
                      <div><Link href="/shop" className="db-btn navy">Shop the drop</Link>
                      <Link href="/fit-room" className="db-btn ghost">Try the Fit Room</Link></div>
                    </div>)}
                </section>
                <section className="db-card">
                  <div className="db-card-head"><h2>{orders.length || wishlist.length ? "Picked for you" : "Start with these"}</h2>
                    <Link href="/shop">Shop all →</Link></div>
                  <div className="db-products">
                    {recentIds.map((id) => <ProductCard key={id} product={byId(id)} wished={wishlist.includes(id)} onWishChange={setWishlist} />)}
                  </div>
                </section>
              </>)}

              {tab === "overview" && <RecentlyViewed />}

              {tab === "returns" && (
                <section className="db-card">
                  <div className="db-card-head"><h2>Returns &amp; exchange</h2>
                    <Link href="/track-order">Track order →</Link></div>
                  <p className="rv-note">7-day size/colour exchange on unworn pieces with tags. Pick your order, choose the items, and we confirm the next step.</p>
                  <ReturnsPanel orders={orders} />
                </section>
              )}

              {tab === "orders" && (
                <section className="db-card">
                  <div className="db-card-head"><h2>My orders</h2><span>{orders.length} order(s)</span></div>
                  <div className="db-filter" role="group" aria-label="Filter orders">
                    {["All", "Active", "Delivered", "Cancelled"].map((f) => (
                      <button key={f} type="button" className={orderFilter === f ? "on" : undefined} onClick={() => setOrderFilter(f)}>{f}</button>))}
                  </div>
                  {filteredOrders.length ? <div className="db-stack">{filteredOrders.map((o) => orderCard(o))}</div> : (
                    <div className="db-empty"><img src="/images/fabriklo-asset-091867.png" alt="" />
                      <h3 className="display">{orders.length ? "Nothing in this filter" : "No orders yet"}</h3>
                      <p>{orders.length ? "Try another status filter." : "Orders you place will appear here with tracking and invoices."}</p>
                      <Link href="/shop" className="db-btn navy">Shop the drop</Link></div>)}
                </section>
              )}

              {tab === "profile" && (
                <form className="db-card db-form" onSubmit={async (e) => { e.preventDefault(); writeProfile(profile);
                  try { const { user: u } = await authApi.updateProfile({ name: profile.name, email: profile.email || null }); cacheUser(u); setAuthUser(u); setMsg("Profile saved."); }
                  catch (err) { setMsg(err instanceof Error ? err.message : "Saved on this device."); } }}>
                  <div className="db-card-head"><h2>Profile</h2><span>{authUser?.phoneVerified ? "Phone verified ✓" : "Member"}</span></div>
                  <div className="db-profile-top">
                    <div className="db-avatar lg" style={{ background: avatarColour }}>{first.charAt(0).toUpperCase()}</div>
                    <div><b>{profile.name || user.name}</b><p>{user.id}</p>
                      <div className="db-swatches" aria-label="Avatar colour">
                        {AVATAR_COLOURS.map((c) => <button key={c} type="button" aria-label={`Avatar colour ${c}`}
                          className={avatarColour === c ? "on" : undefined} style={{ background: c }}
                          onClick={() => { setAvatarColour(c); save("fabriklo_avatar_colour", c); }} />)}
                      </div></div>
                  </div>
                  <label className="pg-field"><span>Full name</span>
                    <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} autoComplete="name" required /></label>
                  <div className="pg-fields-2">
                    <label className="pg-field"><span>Email</span>
                      <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} autoComplete="email" placeholder="you@example.com" /></label>
                    <label className="pg-field"><span>Mobile number</span>
                      <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} autoComplete="tel" inputMode="tel" placeholder="01712 345678" /></label>
                  </div>
                  <p className="db-hint">Mobile number is your sign-in identity. To change it, contact support from the Help page.</p>
                  <button type="submit" className="db-btn navy">Save profile</button>
                </form>
              )}

              {tab === "address" && (
                <section className="db-card">
                  <div className="db-card-head"><h2>Address book</h2>
                    <button type="button" onClick={() => setAddrForm({ id: `addr-${Date.now()}`, label: "Home", name: profile.name, phone: profile.phone, zone: "dhaka", address: "" })}>+ Add address</button></div>
                  {addresses.length && !addrForm ? (
                    <div className="db-addr-grid">{addresses.map((a) => (
                      <article className={`db-addr${a.isDefault ? " default" : ""}`} key={a.id}>
                        <div><b>{a.label}</b>{a.isDefault && <span className="db-chip green">Default</span>}</div>
                        <p><strong>{a.name}</strong> · {a.phone}</p><p>{a.address}</p>
                        <small>{a.zone === "dhaka" ? "Inside Dhaka · delivery ৳60" : "Outside Dhaka · delivery ৳120"}</small>
                        <div className="db-addr-actions">
                          {!a.isDefault && <button type="button" onClick={() => { const l = addresses.map((x) => ({ ...x, isDefault: x.id === a.id })); persistAddresses(l); syncDefault(a); setMsg("Default address updated."); }}>Set default</button>}
                          <button type="button" onClick={() => setAddrForm(a)}>Edit</button>
                          <button type="button" className="danger" onClick={() => { persistAddresses(addresses.filter((x) => x.id !== a.id)); setMsg("Address removed."); }}>Delete</button>
                        </div>
                      </article>))}</div>
                  ) : !addrForm ? (
                    <div className="db-empty"><h3 className="display">No saved address</h3>
                      <p>Save your delivery address once and checkout becomes one tap.</p>
                      <button type="button" className="db-btn navy" onClick={() => setAddrForm({ id: `addr-${Date.now()}`, label: "Home", name: profile.name, phone: profile.phone, zone: "dhaka", address: "", isDefault: true })}>Add address</button></div>
                  ) : null}
                  {addrForm && (
                    <form className="db-form" onSubmit={async (e) => { e.preventDefault();
                      const exists = addresses.some((a) => a.id === addrForm.id);
                      let list = exists ? addresses.map((a) => a.id === addrForm.id ? addrForm : a) : [...addresses, addrForm];
                      if (addrForm.isDefault || list.length === 1) list = list.map((a) => ({ ...a, isDefault: a.id === addrForm.id }));
                      persistAddresses(list);
                      const d = list.find((a) => a.isDefault); if (d) await syncDefault(d);
                      setAddrForm(null); setMsg("Address saved."); }}>
                      <div className="pg-fields-2">
                        <label className="pg-field"><span>Label</span><input value={addrForm.label} onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })} placeholder="Home / Office" required /></label>
                        <label className="pg-field"><span>Zone</span>
                          <select value={addrForm.zone} onChange={(e) => setAddrForm({ ...addrForm, zone: e.target.value as Address["zone"] })}>
                            <option value="dhaka">Inside Dhaka</option><option value="outside">Outside Dhaka</option></select></label>
                      </div>
                      <div className="pg-fields-2">
                        <label className="pg-field"><span>Recipient name</span><input value={addrForm.name} onChange={(e) => setAddrForm({ ...addrForm, name: e.target.value })} required /></label>
                        <label className="pg-field"><span>Mobile number</span><input value={addrForm.phone} onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })} inputMode="tel" required /></label>
                      </div>
                      <label className="pg-field"><span>Full address</span>
                        <textarea rows={3} value={addrForm.address} onChange={(e) => setAddrForm({ ...addrForm, address: e.target.value })} placeholder="House, Road, Area, District" required /></label>
                      <label className="db-check"><input type="checkbox" checked={Boolean(addrForm.isDefault)}
                        onChange={(e) => setAddrForm({ ...addrForm, isDefault: e.target.checked })} /> Use as default delivery address</label>
                      <div className="db-row">
                        <button type="submit" className="db-btn navy">Save address</button>
                        <button type="button" className="db-btn ghost" onClick={() => setAddrForm(null)}>Cancel</button>
                      </div>
                    </form>)}
                </section>
              )}

              {tab === "wishlist" && (
                <section className="db-card">
                  <div className="db-card-head"><h2>Wishlist</h2><span>{wishlist.length} saved · <Link href="/wishlist">Share wishlist →</Link></span></div>
                  {wishlist.length ? <div className="db-products">{wishlist.map((id) => (
                    <ProductCard key={id} product={byId(id)} wished onWishChange={setWishlist} />))}</div> : (
                    <div className="db-empty"><h3 className="display">Nothing saved yet</h3>
                      <p>Tap the heart on any piece and it will wait for you here.</p>
                      <Link href="/shop" className="db-btn navy">Browse the drop</Link></div>)}
                </section>
              )}

              {tab === "security" && (<>
                <form className="db-card db-form" onSubmit={async (e) => { e.preventDefault();
                  if (pw.next.length < 6) { setMsg("New password must be at least 6 characters."); return; }
                  if (pw.next !== pw.confirm) { setMsg("New passwords do not match."); return; }
                  try { await authApi.changePassword(pw.current, pw.next); setPw({ current: "", next: "", confirm: "" }); setMsg("Password changed successfully."); }
                  catch (err) { setMsg(err instanceof Error ? err.message : "Could not change password."); } }}>
                  <div className="db-card-head"><h2>Security</h2><span>{authUser?.phoneVerified ? "Verified account ✓" : "Account"}</span></div>
                  <label className="pg-field"><span>Current password</span>
                    <input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" required /></label>
                  <div className="pg-fields-2">
                    <label className="pg-field"><span>New password</span>
                      <input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" required /></label>
                    <label className="pg-field"><span>Confirm new password</span>
                      <input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" required /></label>
                  </div>
                  <button type="submit" className="db-btn navy">Change password</button>
                </form>
                <section className="db-card">
                  <div className="db-card-head"><h2>Sessions</h2></div>
                  <div className="db-session"><span className="db-dot-live" /><div><b>This device</b><p>Signed in as {user.id}</p></div>
                    <button type="button" className="db-btn ghost" onClick={signOut}>Sign out</button></div>
                  <p className="db-hint">Forgot your password? Sign out and use “Forgot password” on the sign-in page — a code will be sent to your mobile.</p>
                </section>
              </>)}

              {tab === "notifications" && (
                <section className="db-card">
                  <div className="db-card-head"><h2>Notifications</h2><span>Saved on this device</span></div>
                  {([["orders", "Order updates", "Confirmation and status changes for your orders"],
                     ["delivery", "Delivery alerts", "When your parcel is on the way and delivered"],
                     ["newDrops", "New drops", "Be first when a new collection lands"],
                     ["offers", "Offers & promo codes", "Member offers and seasonal sales"],
                     ["sms", "SMS", "Important updates by text message"],
                     ["email", "Email", "Receipts and account emails"]] as Array<[keyof typeof notif, string, string]>).map(([k, l, d]) => (
                    <div className="db-toggle-row" key={k}>
                      <div><b>{l}</b><p>{d}</p></div>
                      <button type="button" role="switch" aria-checked={notif[k]} aria-label={l}
                        className={`db-switch${notif[k] ? " on" : ""}`}
                        onClick={() => { const n = { ...notif, [k]: !notif[k] }; setNotif(n); save("fabriklo_notif_v1", n); }}><span /></button>
                    </div>))}
                </section>
              )}

              {tab === "settings" && (
                <section className="db-card db-form">
                  <div className="db-card-head"><h2>Settings</h2><span>Saved on this device</span></div>
                  <div className="pg-fields-2">
                    <label className="pg-field"><span>Language</span>
                      <select value={settings.language} onChange={(e) => { const s = { ...settings, language: e.target.value }; setSettings(s); save("fabriklo_settings_v1", s); }}>
                        <option>English</option><option>বাংলা</option></select></label>
                    <label className="pg-field"><span>Currency</span>
                      <select value={settings.currency} onChange={(e) => { const s = { ...settings, currency: e.target.value }; setSettings(s); save("fabriklo_settings_v1", s); }}>
                        <option>BDT (৳)</option></select></label>
                    <label className="pg-field"><span>Preferred size</span>
                      <select value={settings.size} onChange={(e) => { const s = { ...settings, size: e.target.value }; setSettings(s); save("fabriklo_settings_v1", s); setMsg(`Preferred size set to ${e.target.value}.`); }}>
                        {["S", "M", "L", "XL"].map((s) => <option key={s}>{s}</option>)}</select></label>
                    <label className="pg-field"><span>Delivery zone</span>
                      <select value={addresses.find((a) => a.isDefault)?.zone ?? "dhaka"} onChange={() => go("address")}>
                        <option value="dhaka">Inside Dhaka</option><option value="outside">Outside Dhaka</option></select></label>
                  </div>
                  <div className="db-toggle-row"><div><b>Compact dashboard</b><p>Tighter cards and spacing on this device</p></div>
                    <button type="button" role="switch" aria-checked={settings.compact} aria-label="Compact dashboard"
                      className={`db-switch${settings.compact ? " on" : ""}`}
                      onClick={() => { const s = { ...settings, compact: !settings.compact }; setSettings(s); save("fabriklo_settings_v1", s); }}><span /></button></div>
                  <div className="db-row">
                    <Link href="/faq" className="db-btn ghost">Help centre</Link>
                    <Link href="/contact" className="db-btn ghost">Contact us</Link>
                    <button type="button" className="db-btn red" onClick={signOut}>Sign out</button>
                  </div>
                </section>
              )}
            </main>
          </div>
        </div>

        {/* Mobile bottom tab bar */}
        <nav className="db-mobilebar" aria-label="Dashboard">
          {([["overview", "Home", "◎"], ["orders", "Orders", "▦"], ["wishlist", "Saved", "♡"], ["profile", "Profile", "◉"]] as Array<[Tab, string, string]>).map(([k, l, i]) => (
            <button key={k} type="button" className={tab === k ? "on" : undefined} onClick={() => go(k)}>
              <span aria-hidden="true">{i}</span>{l}</button>))}
          <Link href="/cart"><span aria-hidden="true">▣</span>Bag{bag ? ` ${bag}` : ""}</Link>
        </nav>

        {/* Invoice modal */}
        {invoice && (
          <div className="db-modal-bg" role="dialog" aria-modal="true" aria-label={`Invoice ${invoice.orderId}`}
            onClick={() => setInvoice(null)}>
            <div className="db-invoice" onClick={(e) => e.stopPropagation()}>
              <div className="db-invoice-head">
                <img src="/images/fabriklo-asset-091867.png" alt="Fabriklo" />
                <div><b>INVOICE</b><p>{invoice.orderId} · {dateFmt(invoice.placedAt)}</p></div>
                <button type="button" aria-label="Close invoice" onClick={() => setInvoice(null)}>×</button>
              </div>
              <p className="db-invoice-meta"><b>{invoice.name}</b> · {invoice.phone}<br />{invoice.address}</p>
              {invoice.items.map((it) => { const p = findProduct(it.id) ?? byId(it.id); return (
                <div className="db-invoice-line" key={`${it.id}-${it.size}`}>
                  <span>{p.name}<small>Size {it.size} × {it.qty}</small></span><b>{formatTaka(p.price * it.qty)}</b></div>); })}
              <div className="db-invoice-line total"><span>Total ({invoice.payment === "cod" ? "Cash on Delivery" : invoice.payment})</span><b>{formatTaka(invoice.total)}</b></div>
              <div className="db-row">
                <button type="button" className="db-btn navy" onClick={() => window.print()}>Print invoice</button>
                <button type="button" className="db-btn ghost" onClick={() => setInvoice(null)}>Close</button>
              </div>
            </div>
          </div>
        )}
      </section>
    </SiteChrome>
  );
}
