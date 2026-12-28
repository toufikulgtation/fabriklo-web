"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { byId, formatTaka } from "@/lib/catalog";
import { readLastOrder, readOrders, type StoredOrder } from "@/lib/store";
import SiteChrome, { PageHero } from "./SiteChrome";
import { trackOrder } from "@/lib/orders";
import { useProducts } from "@/lib/use-storefront";
import { saveOrder } from "@/lib/store";

const STEPS = ["Order placed", "Confirmed", "Stitching & packing", "On the way", "Delivered"];

export function OrderTimeline({ status }: { status: string }) {
  const idx = Math.max(0, STEPS.findIndex((s) => s.toLowerCase() === status.toLowerCase()));
  return (
    <ol className="pg-timeline" aria-label="Order progress">
      {STEPS.map((step, i) => (
        <li key={step} className={i < idx ? "done" : i === idx ? "now" : undefined}>
          <span className="pg-dot">{i < idx ? "✓" : i + 1}</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

function OrderCard({ order }: { order: StoredOrder }) {
  useProducts(); // register backend products for line items
  return (
    <div className="pg-panel pg-order">
      <div className="pg-order-head">
        <div>
          <span className="label pg-kicker">Order {order.orderId}</span>
          <h2 className="display">{order.status}</h2>
          <p>{order.zone === "dhaka" ? "Estimated delivery: 24–48 hours inside Dhaka." : "Estimated delivery: 3–5 days nationwide."}</p>
        </div>
        <b className="pg-price">{formatTaka(order.total)}</b>
      </div>
      <OrderTimeline status={order.status} />
      <div className="pg-lines">
        {order.items.map((it) => {
          const p = byId(it.id);
          return (
            <div className="pg-line" key={`${it.id}-${it.size}`}>
              <span className="pg-line-media" style={{ background: p.colourHex }}><img src={p.img} alt={p.name} /></span>
              <div className="pg-line-body"><b>{p.name}</b><small>Size {it.size} × {it.qty}</small></div>
              <b>{formatTaka(p.price * it.qty)}</b>
            </div>
          );
        })}
      </div>
      <div className="pg-order-meta">
        <span>Recipient<strong>{order.name} · {order.phone}</strong></span>
        <span>Address<strong>{order.address}</strong></span>
        <span>Payment<strong>{order.payment === "cod" ? "Cash on Delivery" : order.payment === "bkash" ? "bKash" : "Card / Nagad"}</strong></span>
      </div>
    </div>
  );
}

export function OrderSuccessView() {
  const [order, setOrder] = useState<StoredOrder | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setOrder(readLastOrder()); setHydrated(true); }, []);

  return (
    <SiteChrome>
      <PageHero kicker="Order Confirmed" title="It's" accent="yours"
        sub="Your pieces are being stitched into the delivery run. Keep your order code — it is your key to tracking." />
      <section className="wrap pg-section pg-narrow">
        {hydrated && !order ? (
          <div className="pg-empty">
            <img src="/images/fabriklo-asset-091867.png" alt="" />
            <h2 className="display">No recent order</h2>
            <p>Place an order from the drop and your confirmation will live here.</p>
            <Link href="/shop" className="pg-cta">Shop the drop →</Link>
          </div>
        ) : order ? (
          <>
            <div className="pg-success-badge" aria-hidden="true">✓</div>
            <OrderCard order={order} />
            <div className="pg-cta-row">
              <Link href={`/track-order?code=${encodeURIComponent(order.orderId)}`} className="pg-cta">Track this order →</Link>
              <Link href="/shop" className="pg-ghost">Continue shopping</Link>
            </div>
          </>
        ) : null}
      </section>
    </SiteChrome>
  );
}

export function TrackOrderView() {
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<StoredOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("code");
    const last = readLastOrder();
    if (q) setCode(q);
    else if (last) setCode(last.orderId);
    if (last?.phone) setPhone(last.phone);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim();
    const cleanPhone = phone.trim();
    if (!cleanCode) { setError("Enter your order code, e.g. FAB-123456."); return; }
    if (!/^(\+?880|0)1[3-9]\d{8}$/.test(cleanPhone.replace(/[\s-]/g, ""))) {
      setError("Enter the mobile number used for this order.");
      return;
    }
    setLoading(true); setError(null);
    try {
      const remote = await trackOrder(cleanCode, cleanPhone);
      saveOrder(remote); setFound(remote);
    } catch {
      // Generic on purpose: never reveal whether the code or the
      // phone number was the mismatch.
      setFound(null);
      setError("We could not find an order with that code and mobile number. Check both and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SiteChrome>
      <PageHero kicker="Track Order" title="Where is" accent="my stitch?"
        sub="Enter your order code and mobile number to follow your parcel from our rail to your door." />
      <section className="wrap pg-section pg-narrow">
        <form className="pg-panel pg-track-form" onSubmit={submit} noValidate>
          <label className="pg-field"><span>Order code</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="FAB-123456" autoComplete="off" />
          </label>
          <label className="pg-field"><span>Mobile number *</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01712 345678" inputMode="tel" autoComplete="tel" required />
          </label>
          <button type="submit" className="pg-cta" disabled={loading}>{loading ? "Tracking…" : "Track order →"}</button>
          {error && <p className="pg-msg" role="alert">{error}</p>}
        </form>
        {found && <OrderCard order={found} />}
        <p className="rv-note" style={{ marginTop: 20 }}>
          Wrong size or colour? <Link href="/returns" className="pg-textlink">Request a return or exchange →</Link>
          {" "}or manage it from your <Link href="/dashboard?tab=returns" className="pg-textlink">dashboard</Link>.
        </p>
      </section>
    </SiteChrome>
  );
}
