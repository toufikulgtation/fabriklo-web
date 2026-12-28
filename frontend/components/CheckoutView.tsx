"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { readBag, readPromoCode, saveOrder, writePromoCode } from "@/lib/store";
import { checkStock, stockLineMessage } from "@/lib/stock";
import { validateCoupon, type CouponResult } from "@/lib/storefront";
import { useProducts, usePublicSettings } from "@/lib/use-storefront";
import Image from "next/image";
import { createOrder } from "@/lib/orders";
import {
  byId,
  formatTaka,
  type BagItem,
} from "@/lib/catalog";

type DeliveryZone = "dhaka" | "outside";
type PaymentMethod = "cod" | "bkash" | "card";

interface OrderReceipt {
  orderId: string;
  name: string;
  phone: string;
  address: string;
  zone: DeliveryZone;
  payment: PaymentMethod;
  total: number;
  items: BagItem[];
}

export default function CheckoutView() {
  const router = useRouter();
  useProducts(); // register backend products for bag line items
  const settings = usePublicSettings();
  const [bag, setBag] = useState<BagItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  // Form state
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [zone, setZone] = useState<DeliveryZone>("dhaka");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [payment, setPayment] = useState<PaymentMethod>("cod");

  // Promo code
  const [promoInput, setPromoInput] = useState("");
  const [coupon, setCoupon] = useState<CouponResult | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMsg, setPromoMsg] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [receipt] = useState<OrderReceipt | null>(null);

  useEffect(() => {
    setBag(readBag());
    const saved = readPromoCode();
    if (saved) setPromoInput(saved);
    setHydrated(true);
  }, []);

  const subtotal = useMemo(
    () => bag.reduce((sum, item) => sum + (item.price ?? byId(item.id).price) * item.qty, 0),
    [bag]
  );

  const zoneCharge = zone === "dhaka" ? settings.dhakaCharge : settings.outsideCharge;
  const freeDelivery = settings.freeAbove !== null && subtotal >= settings.freeAbove;
  const shippingBase = bag.length === 0 || freeDelivery ? 0 : zoneCharge;
  const paymentOptions = ([
    { id: "cod", title: "Cash on Delivery", sub: "Pay when your parcel arrives" },
    { id: "bkash", title: "bKash", sub: "Instant mobile wallet" },
    { id: "card", title: "Card / Nagad", sub: "Pay by card or Nagad" },
  ] as const).filter((o) => settings.paymentMethods[o.id]);
  // If the selected method gets disabled by settings, fall back to an enabled one.
  useEffect(() => {
    if (paymentOptions.length && !paymentOptions.some((o) => o.id === payment)) {
      setPayment(paymentOptions[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);
  const discount = coupon?.valid ? coupon.discount : 0;
  const shippingDiscount = coupon?.valid ? coupon.shippingDiscount : 0;
  const shipping = Math.max(0, shippingBase - shippingDiscount);
  const grandTotal = Math.max(0, subtotal - discount + shipping);

  const handleApplyPromo = async (raw?: string) => {
    const code = (raw ?? promoInput).trim().toUpperCase();
    if (!code || promoBusy) return;
    setPromoBusy(true);
    const result = await validateCoupon(code, subtotal, zone);
    setPromoBusy(false);
    setCoupon(result);
    if (result.valid) {
      writePromoCode(code);
      setPromoMsg(result.shippingDiscount > 0 && result.discount === 0
        ? `Free delivery applied (${code})`
        : `${formatTaka(result.discount)} off applied (${code})`);
    } else {
      writePromoCode("");
      setPromoMsg(result.error ?? "That code is not valid.");
    }
  };
  // Saved/applied code re-validates against live subtotal + zone.
  useEffect(() => {
    if (hydrated && promoInput.trim() && subtotal > 0) void handleApplyPromo(promoInput);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, zone, subtotal]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!bag.length || placing) return;
    const cleanName = name.trim(); const cleanPhone = phone.trim(); const cleanAddr = address.trim();
    if (cleanName.length < 2) { setFormError("Please enter your full name."); return; }
    if (!/^(\+?880|0)?1[3-9]\d{8}$/.test(cleanPhone.replace(/[\s-]/g, ""))) { setFormError("Please enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX)."); return; }
    if (cleanAddr.length < 8) { setFormError("Please enter your full delivery address."); return; }
    if (!paymentOptions.some((o) => o.id === payment)) { setFormError("Please choose an available payment method."); return; }
    setFormError(null); setPlacing(true);
    // Variant-aware stock warning — never auto-adjust quantities.
    const checked = await checkStock(bag);
    if (checked && !checked.ok) {
      const msgs = checked.lines.filter((l) => !l.ok).map(stockLineMessage);
      setFormError(`Stock warning: ${msgs.join(" ")} Please update your bag and try again.`);
      setPlacing(false);
      return;
    }
    try {
      const order = await createOrder({
        customerName: cleanName, phone: cleanPhone, email: email.trim() || undefined,
        zone, address: cleanAddr, note: note.trim() || undefined, paymentMethod: payment,
        promoCode: coupon?.valid ? coupon.code : undefined, items: bag,
      });
      saveOrder(order);
      try { window.localStorage.setItem("fabriklo_bag_v1", "[]"); writePromoCode(""); window.dispatchEvent(new Event("fabriklo-store")); } catch {}
      setBag([]);
      router.push("/order-success");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Order failed. Try again.");
      setPlacing(false);
    }
  };

  return (
    <div className="chk-page">
      <header className="scrolled">
        <div className="wrap bar">
          <Link className="brand" href="/" aria-label="Fabriklo home">
            <img
              src="/brand/fabriklo-navbar-logo.png"
              alt="Fabriklo — It's you"
            />
          </Link>
          <div className="bar-actions" style={{ marginLeft: "auto" }}>
            <Link className="pdp-back-pill" href="/">
              ← Back to Store
            </Link>
          </div>
        </div>
      </header>

      <main className="chk-main wrap">
        {receipt ? (
          <section className="chk-receipt" aria-label="Order confirmation">
            <span className="label" style={{ color: "var(--green)" }}>
              Order Confirmed
            </span>
            <h1 className="display">
              Thank you, <em>{receipt.name.split(" ")[0]}.</em>
            </h1>
            <p className="chk-receipt-sub">
              Your order <strong>{receipt.orderId}</strong> has been placed.
              {receipt.zone === "dhaka"
                ? " Estimated delivery: 24–48 hours inside Dhaka."
                : " Estimated delivery: 3–5 days nationwide."}
            </p>

            <div className="chk-receipt-box">
              <div className="chk-receipt-row">
                <span>Order Reference</span>
                <strong>{receipt.orderId}</strong>
              </div>
              <div className="chk-receipt-row">
                <span>Recipient</span>
                <strong>
                  {receipt.name} · {receipt.phone}
                </strong>
              </div>
              <div className="chk-receipt-row">
                <span>Address</span>
                <strong>{receipt.address}</strong>
              </div>
              <div className="chk-receipt-row">
                <span>Payment</span>
                <strong>
                  {receipt.payment === "cod"
                    ? "Cash on Delivery"
                    : receipt.payment === "bkash"
                      ? "bKash"
                      : "Card / Nagad"}
                </strong>
              </div>
              <div className="chk-receipt-row total">
                <span>Total Payable</span>
                <strong>{formatTaka(receipt.total)}</strong>
              </div>
            </div>

            <div className="chk-receipt-items">
              {receipt.items.map((it) => {
                const p = byId(it.id);
                return (
                  <div className="chk-sum-item" key={`${it.id}-${it.variantId ?? it.colour ?? ""}-${it.size}`}>
                    <Image src={p.img} alt={p.name} width={160} height={160} sizes="80px" loading="lazy" />
                    <div>
                      <strong>{p.name}</strong>
                      <small>
                        {it.colour ? `${it.colour} · ` : ""}Size {it.size} × {it.qty}
                      </small>
                    </div>
                    <span>{formatTaka((it.price ?? p.price) * it.qty)}</span>
                  </div>
                );
              })}
            </div>

            <Link href="/" className="cta chk-home-cta">
              <span>Continue Shopping →</span>
            </Link>
          </section>
        ) : hydrated && bag.length === 0 ? (
          <section className="chk-empty">
            <img src="/images/fabriklo-asset-091867.png" alt="" />
            <h1 className="display">Your bag is empty</h1>
            <p>Pick a piece from the drop or the 3D boutique before checking out.</p>
            <Link href="/#shop" className="cta">
              <span>Explore Drop 01 →</span>
            </Link>
          </section>
        ) : (
          <>
            <div className="chk-head">
              <span className="label" style={{ color: "var(--red)" }}>
                Fabriklo · Express Checkout
              </span>
              <h1 className="display">
                Complete your <em>order</em>
              </h1>
            </div>

            <div className="chk-grid">
              {/* Left: Shipping & Payment Form */}
              <form className="chk-form" onSubmit={handleSubmit} noValidate>
                <div className="chk-card">
                  <h2 className="chk-card-title">01 · Delivery Details</h2>

                  <div className="chk-fields-2">
                    <label className="chk-field">
                      <span>Full Name *</span>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Toufikul Islam"
                        required
                      />
                    </label>
                    <label className="chk-field">
                      <span>Mobile Number *</span>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="017XXXXXXXX"
                        required
                      />
                    </label>
                  </div>

                  <label className="chk-field">
                    <span>Email (optional)</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                    />
                  </label>

                  <div className="chk-field">
                    <span>Delivery Zone *</span>
                    <div className="chk-zone-grid">
                      <button
                        type="button"
                        className={`chk-choice${zone === "dhaka" ? " on" : ""}`}
                        onClick={() => setZone("dhaka")}
                      >
                        <strong>Inside Dhaka</strong>
                        <small>24–48h · {formatTaka(settings.dhakaCharge)}</small>
                      </button>
                      <button
                        type="button"
                        className={`chk-choice${zone === "outside" ? " on" : ""}`}
                        onClick={() => setZone("outside")}
                      >
                        <strong>Outside Dhaka</strong>
                        <small>3–5 days · {formatTaka(settings.outsideCharge)}</small>
                      </button>
                    </div>
                  </div>

                  {settings.freeAbove !== null && (
                    <p className="chk-promo-msg ok" role="status">
                      {freeDelivery
                        ? "Free delivery applied to this order."
                        : `Free delivery on orders of ${formatTaka(settings.freeAbove)} or more.`}
                    </p>
                  )}

                  <label className="chk-field">
                    <span>Full Address *</span>
                    <textarea
                      rows={3}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="House, Road, Area, District"
                      required
                    />
                  </label>

                  <label className="chk-field">
                    <span>Delivery Note (optional)</span>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Call before arriving, gift wrap, etc."
                    />
                  </label>
                </div>

                <div className="chk-card">
                  <h2 className="chk-card-title">02 · Payment Method</h2>
                  <div className="chk-pay-grid">
                    {paymentOptions.length ? paymentOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`chk-choice${payment === opt.id ? " on" : ""}`}
                        onClick={() => setPayment(opt.id)}
                      >
                        <strong>{opt.title}</strong>
                        <small>{opt.sub}</small>
                      </button>
                    )) : (
                      <p className="chk-error" role="alert">No payment method is available right now. Please contact us to complete your order.</p>
                    )}
                  </div>
                </div>

                {formError && (
                  <p className="chk-error" role="alert">
                    {formError}
                  </p>
                )}

                <button type="submit" className="cta chk-submit" disabled={placing} aria-busy={placing}>
                  <span>{placing ? "Placing order…" : `Place Order · ${formatTaka(grandTotal)}`}</span>
                </button>
              </form>

              {/* Right: Order Summary */}
              <aside className="chk-summary" aria-label="Order summary">
                <div className="chk-card">
                  <h2 className="chk-card-title">
                    Your Bag ({bag.reduce((s, i) => s + i.qty, 0)})
                  </h2>

                  <div className="chk-sum-list">
                    {bag.map((item) => {
                      const p = byId(item.id);
                      return (
                        <div
                          className="chk-sum-item"
                          key={`${item.id}-${item.variantId ?? item.colour ?? ""}-${item.size}`}
                        >
                          <Image src={p.img} alt={p.name} width={160} height={160} sizes="80px" loading="lazy" />
                          <div>
                            <strong>{p.name}</strong>
                            <small>
                              {item.colour ? `${item.colour} · ` : ""}Size {item.size} × {item.qty}
                            </small>
                          </div>
                          <span>{formatTaka((item.price ?? p.price) * item.qty)}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Promo Code */}
                  <div className="chk-promo">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value)}
                      placeholder="Promo code"
                      aria-label="Promo code"
                    />
                    <button type="button" onClick={() => void handleApplyPromo()} disabled={promoBusy}>
                      {promoBusy ? "Checking…" : "Apply"}
                    </button>
                  </div>
                  {promoMsg && (
                    <p
                      className={`chk-promo-msg${coupon?.valid ? " ok" : ""}`}
                    >
                      {promoMsg}
                    </p>
                  )}

                  <div className="chk-totals">
                    <div className="chk-tot-row">
                      <span>Subtotal</span>
                      <span>{formatTaka(subtotal)}</span>
                    </div>
                    {discount > 0 && (
                      <div className="chk-tot-row discount">
                        <span>Promo ({coupon?.code})</span>
                        <span>−{formatTaka(discount)}</span>
                      </div>
                    )}
                    {shippingDiscount > 0 && (
                      <div className="chk-tot-row discount">
                        <span>Delivery discount</span>
                        <span>−{formatTaka(shippingDiscount)}</span>
                      </div>
                    )}
                    <div className="chk-tot-row">
                      <span>Delivery</span>
                      <span>{formatTaka(shipping)}</span>
                    </div>
                    <div className="chk-tot-row grand">
                      <span>Total</span>
                      <strong>{formatTaka(grandTotal)}</strong>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
