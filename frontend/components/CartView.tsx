"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { byId, formatTaka, type BagItem, type Size } from "@/lib/catalog";
import { readBag, readPromoCode, writeBag, writePromoCode } from "@/lib/store";
import { checkStock, fetchStockDetail, readCachedStock, stockLineMessage, type StockMap } from "@/lib/stock";
import { validateCoupon, type CouponResult } from "@/lib/storefront";
import Image from "next/image";
import SiteChrome, { PageHero } from "./SiteChrome";
import { useProducts, usePublicSettings } from "@/lib/use-storefront";

export default function CartView() {
  const router = useRouter();
  useProducts(); // register backend products for bag line items
  const settings = usePublicSettings();
  const [bag, setBag] = useState<BagItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [zone, setZone] = useState<"dhaka" | "outside">("dhaka");
  const [promoInput, setPromoInput] = useState("");
  const [coupon, setCoupon] = useState<CouponResult | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMsg, setPromoMsg] = useState<string | null>(null);
  const [stock, setStock] = useState<StockMap>({});
  const [stockChecked, setStockChecked] = useState(false);
  const [stockMsgs, setStockMsgs] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [highlight, setHighlight] = useState(false);
  const lineRefs = useRef(new Map<string, HTMLDivElement>());
  const bagRef = useRef<BagItem[]>([]);
  bagRef.current = bag;

  const update = useCallback((next: BagItem[]) => { setBag(next); writeBag(next); }, []);

  /** Variant-aware issues. Never auto-adjusts — user must reduce/remove. */
  const lineKey = (i: BagItem) => `${i.id}-${i.variantId ?? i.colour ?? ""}-${i.size}`;
  const stockIssues = useCallback((current: BagItem[], map: StockMap, variantMap: StockMap = {}) => {
    const issues: { key: string; id: string; stock: number; qty: number; message: string }[] = [];
    const seen = new Set<string>();
    for (const item of current) {
      const key = lineKey(item);
      if (seen.has(key)) continue; seen.add(key);
      const qty = current.filter((i) => lineKey(i) === key).reduce((sum, i) => sum + i.qty, 0);
      const label = `${byId(item.id).name}${item.colour ? ` · ${item.colour}` : ""} · Size ${item.size}`;
      if (item.variantId && variantMap[item.variantId] !== undefined) {
        const available = variantMap[item.variantId];
        if (available === 0) issues.push({ key, id: item.id, stock: 0, qty, message: `${label} is out of stock — please remove it from your bag.` });
        else if (qty > available) issues.push({ key, id: item.id, stock: available, qty, message: `Only ${available} left of ${label} — please reduce the quantity to ${available} (you have ${qty}).` });
      } else if (!item.variantId && map[item.id] !== undefined) {
        const available = map[item.id];
        const totalQty = current.filter((i) => i.id === item.id && !i.variantId).reduce((sum, i) => sum + i.qty, 0);
        if (available === 0) issues.push({ key, id: item.id, stock: 0, qty, message: `${byId(item.id).name} is out of stock — please remove it from your bag.` });
        else if (totalQty > available && !issues.some((x) => x.id === item.id)) issues.push({ key, id: item.id, stock: available, qty: totalQty, message: `Only ${available} left of ${byId(item.id).name} — please reduce the quantity to ${available} (you have ${totalQty}).` });
      }
    }
    return issues;
  }, []);

  const [variantStock, setVariantStock] = useState<StockMap>({});

  /** Live variant-aware validation via POST stock/check on checkout click. */
  const validate = useCallback(async (current: BagItem[]) => {
    if (current.length === 0) { setStockChecked(true); setStockMsgs([]); return { ok: true, issues: [] as ReturnType<typeof stockIssues> }; }
    const [detail, checked] = await Promise.all([
      fetchStockDetail(current.map((i) => i.id)),
      checkStock(current),
    ]);
    const map = detail?.stock ?? readCachedStock();
    const vmap = detail?.variantStock ?? {};
    setStock(map); setVariantStock(vmap); setStockChecked(true);
    if (checked) {
      const bad = checked.lines.filter((l) => !l.ok);
      const issues = bad.map((l) => ({
        key: `${l.productId}-${l.variantId ?? l.colour ?? ""}-${l.size ?? ""}`,
        id: l.productId, stock: l.stock, qty: l.qty, message: stockLineMessage(l),
      }));
      setStockMsgs(issues.map((i) => i.message));
      return { ok: checked.ok, issues };
    }
    const issues = stockIssues(current, map, vmap);
    setStockMsgs(issues.length ? issues.map((i) => i.message)
      : ["Could not check live stock — quantities will be confirmed at checkout."]);
    return { ok: issues.length === 0, issues };
  }, [stockIssues]);

  useEffect(() => {
    const initial = readBag();
    setBag(initial);
    setHydrated(true);
    setStock(readCachedStock());
    void validate(initial);
  }, [validate]);

  const changeQty = (item: BagItem, delta: number) => {
    if (delta > 0) {
      const available = item.variantId ? variantStock[item.variantId] : stock[item.id];
      if (available !== undefined && item.qty >= available) {
        setHighlight(true);
        setStockMsgs([available === 0
          ? `${byId(item.id).name} · Size ${item.size} is out of stock — please remove it from your bag.`
          : `Only ${available} left of ${byId(item.id).name} · Size ${item.size} — please reduce the quantity to ${available}.`]);
        return;
      }
    }
    const next = bag.map((i) => lineKey(i) === lineKey(item) ? { ...i, qty: i.qty + delta } : i).filter((i) => i.qty > 0);
    update(next);
    const issues = stockIssues(next, stock, variantStock);
    setStockMsgs(issues.map((i) => i.message));
    if (issues.length === 0) setHighlight(false);
  };
  const remove = (item: BagItem) => {
    const next = bag.filter((i) => lineKey(i) !== lineKey(item));
    update(next);
    const issues = stockIssues(next, stock, variantStock);
    setStockMsgs(issues.map((i) => i.message));
    if (issues.length === 0) setHighlight(false);
  };

  const subtotal = useMemo(() => bag.reduce((s, i) => s + (i.price ?? byId(i.id).price) * i.qty, 0), [bag]);
  const discount = coupon?.valid ? coupon.discount : 0;
  const shippingDiscount = coupon?.valid ? coupon.shippingDiscount : 0;
  const freeDelivery = settings.freeAbove !== null && subtotal >= settings.freeAbove;
  const shippingBase = bag.length === 0 || freeDelivery ? 0 : zone === "dhaka" ? settings.dhakaCharge : settings.outsideCharge;
  const shipping = Math.max(0, shippingBase - shippingDiscount);
  const total = Math.max(0, subtotal - discount + shipping);
  const count = bag.reduce((s, i) => s + i.qty, 0);

  const issuesNow = stockIssues(bag, stock, variantStock);
  const issueKeys = new Set(issuesNow.map((i) => i.key));

  const goCheckout = async () => {
    if (bagRef.current.length === 0) return;
    setChecking(true);
    const { ok, issues } = await validate(bagRef.current);
    setChecking(false);
    if (!ok) {
      setHighlight(true);
      setStockMsgs(["Please fix the stock warnings below before checkout.", ...issues.map((i) => i.message)]);
      const first = issues[0];
      const el = first ? lineRefs.current.get(first.key) ?? [...lineRefs.current.entries()].find(([k]) => k.startsWith(`${first.id}-`))?.[1] : undefined;
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setHighlight(false);
    router.push("/checkout");
  };

  const applyPromo = async (raw?: string) => {
    const code = (raw ?? promoInput).trim().toUpperCase();
    if (!code || promoBusy) return;
    setPromoBusy(true);
    const result = await validateCoupon(code, subtotal, zone);
    setPromoBusy(false);
    setCoupon(result);
    if (result.valid) {
      writePromoCode(code);
      setPromoMsg(result.shippingDiscount > 0 && result.discount === 0
        ? `Free delivery applied — ${code}`
        : `${formatTaka(result.discount)} off applied — ${code}`);
    } else {
      writePromoCode("");
      setPromoMsg(result.error ?? "That code is not valid.");
    }
  };
  // Re-validate when zone/subtotal changes under an applied code.
  useEffect(() => {
    if (coupon?.valid) { void applyPromo(coupon.code); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zone]);
  useEffect(() => {
    const saved = readPromoCode();
    if (saved) { setPromoInput(saved); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <SiteChrome>
      <PageHero kicker="Your Bag" title="Almost" accent="yours"
        sub="Check your sizes, apply your code, and take it to checkout. Not for everyone — this bag is for you." />
      <section className="wrap pg-section">
        {hydrated && bag.length === 0 ? (
          <div className="pg-empty">
            <img src="/images/fabriklo-asset-091867.png" alt="" />
            <h2 className="display">Your bag is empty</h2>
            <p>Spin the orbit, pull a piece off the rail, or browse the full drop.</p>
            <Link href="/shop" className="pg-cta">Shop the drop →</Link>
          </div>
        ) : (
          <div className="pg-two">
            <div className="pg-panel">
              <h2 className="pg-panel-title">Pieces ({count})</h2>
              {stockMsgs.length > 0 && (
                <div className="pg-stock-alert" role="alert">
                  {stockMsgs.map((m) => <p key={m}>{m}</p>)}
                </div>
              )}
              <div className="pg-lines">
                {bag.map((item) => {
                  const p = byId(item.id);
                  const available = item.variantId ? variantStock[item.variantId] : stock[item.id];
                  const totalForProduct = item.qty;
                  const out = available === 0;
                  const atCap = available !== undefined && totalForProduct >= available;
                  const low = available !== undefined && available > 0 && available <= 5;
                  const over = available !== undefined && available > 0 && totalForProduct > available;
                  return (
                    <div ref={(el) => { if (el) lineRefs.current.set(lineKey(item), el); else lineRefs.current.delete(lineKey(item)); }}
                      className={`pg-line${out ? " is-out" : ""}${over ? " is-over" : ""}${highlight && issueKeys.has(lineKey(item)) ? " is-highlight" : ""}`} key={lineKey(item)}>
                      <Link href={`/products/${p.id}`} className="pg-line-media" style={{ background: p.colourHex }}>
                        <Image src={p.img} alt={p.name} width={240} height={240} sizes="120px" loading="lazy" />
                      </Link>
                      <div className="pg-line-body">
                        <Link href={`/products/${p.id}`} className="pg-card-name">{p.name}</Link>
                        <small>{item.colour ?? p.colourName} · Size {item.size}</small>
                        {out ? (
                          <small className="pg-stock out">Out of stock — please remove this piece</small>
                        ) : over ? (
                          <small className="pg-stock out">Only {available} left — please reduce quantity to {available} (you have {totalForProduct})</small>
                        ) : low || atCap ? (
                          <small className="pg-stock low">Only {available} left</small>
                        ) : stockChecked && available !== undefined ? (
                          <small className="pg-stock ok">In stock</small>
                        ) : null}
                        <div className="pg-qty">
                          <button type="button" aria-label={`Decrease quantity of ${p.name}`} onClick={() => changeQty(item, -1)}>−</button>
                          <span>{item.qty}</span>
                          <button type="button" aria-label={`Increase quantity of ${p.name}`} disabled={atCap} onClick={() => changeQty(item, 1)}>+</button>
                        </div>
                      </div>
                      <div className="pg-line-end">
                        <b>{formatTaka((item.price ?? p.price) * item.qty)}</b>
                        <small>{formatTaka(item.price ?? p.price)} each</small>
                        <button type="button" className="pg-remove" onClick={() => remove(item)}>Remove</button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <Link href="/shop" className="pg-textlink">← Continue shopping</Link>
            </div>

            <aside className="pg-panel pg-summary" aria-label="Order summary">
              <h2 className="pg-panel-title">Summary</h2>
              <div className="pg-zone">
                <button type="button" className={zone === "dhaka" ? "on" : undefined} onClick={() => setZone("dhaka")}>
                  <strong>Inside Dhaka</strong><small>24–48h · {formatTaka(settings.dhakaCharge)}</small>
                </button>
                <button type="button" className={zone === "outside" ? "on" : undefined} onClick={() => setZone("outside")}>
                  <strong>Outside Dhaka</strong><small>3–5 days · {formatTaka(settings.outsideCharge)}</small>
                </button>
              </div>
              <div className="pg-promo">
                <input value={promoInput} onChange={(e) => setPromoInput(e.target.value)}
                  placeholder="Promo code" aria-label="Promo code"
                  onKeyDown={(e) => { if (e.key === "Enter") void applyPromo(); }} />
                <button type="button" onClick={() => void applyPromo()} disabled={promoBusy}>{promoBusy ? "Checking…" : "Apply"}</button>
              </div>
              {promoMsg && <p className={`pg-msg${coupon?.valid ? " ok" : ""}`} role="status">{promoMsg}</p>}
              <div className="pg-totals">
                <div><span>Subtotal</span><span>{formatTaka(subtotal)}</span></div>
                {discount > 0 && <div className="discount"><span>Promo {coupon?.code}</span><span>−{formatTaka(discount)}</span></div>}
                {shippingDiscount > 0 && <div className="discount"><span>Delivery discount</span><span>−{formatTaka(shippingDiscount)}</span></div>}
                <div><span>Delivery estimate</span><span>{formatTaka(shipping)}</span></div>
                <div className="grand"><span>Total</span><strong>{formatTaka(total)}</strong></div>
              </div>
              <button type="button" className="pg-cta pg-cta-full" disabled={bag.length === 0 || checking} onClick={goCheckout}>
                {checking ? "Checking stock…" : "Checkout →"}
              </button>
              {issuesNow.length > 0 && <p className="pg-msg" role="alert">Stock warning: please reduce the highlighted quantities before checkout.</p>}
              <p className="pg-note">Cash on Delivery, bKash and card available at checkout.</p>
            </aside>
          </div>
        )}
      </section>
    </SiteChrome>
  );
}
