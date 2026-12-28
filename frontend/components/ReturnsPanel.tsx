"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PRODUCTS, SIZES, byId, type Size } from "@/lib/catalog";
import { readOrders, type StoredOrder } from "@/lib/store";
import {
  fetchGuestReturns, fetchMyReturns, submitReturn, type ReturnRequest,
} from "@/lib/storefront";

const REASONS = ["Wrong size", "Wrong colour", "Damaged / defect", "Changed my mind", "Other"];

interface LineState { checked: boolean; qty: number; exchangeSize: Size; }

/** Return / exchange request form + my requests. Works signed-in
 *  (order select) and as guest (order code + phone). */
export default function ReturnsPanel({ orders: ordersProp }: { orders?: StoredOrder[] }) {
  const [orders, setOrders] = useState<StoredOrder[]>(ordersProp ?? []);
  const [orderCode, setOrderCode] = useState("");
  const [phone, setPhone] = useState("");
  const [type, setType] = useState<"return" | "exchange">("exchange");
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState("");
  const [lines, setLines] = useState<Record<string, LineState>>({});
  const [manualProduct, setManualProduct] = useState(PRODUCTS[0].id);
  const [manualSize, setManualSize] = useState<Size>("M");
  const [manualQty, setManualQty] = useState(1);
  const [manualExchange, setManualExchange] = useState<Size>("L");
  const [requests, setRequests] = useState<ReturnRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!ordersProp?.length) setOrders(readOrders());
    fetchMyReturns().then(setRequests).catch(() => {});
  }, [ordersProp]);

  const selected = useMemo(
    () => orders.find((o) => o.orderId.toUpperCase() === orderCode.trim().toUpperCase()),
    [orders, orderCode]);

  useEffect(() => {
    if (!selected) return;
    setPhone((p) => p || selected.phone);
    setLines(Object.fromEntries(selected.items.map((i, idx) => [
      `${idx}`, { checked: true, qty: i.qty, exchangeSize: i.size },
    ])));
  }, [selected]);

  const lookupGuest = async () => {
    setError(null);
    try {
      const items = await fetchGuestReturns(orderCode, phone);
      setRequests(items);
      if (!items.length) setDone("No return/exchange requests found for that order yet.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order not found for that mobile number.");
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const code = orderCode.trim().toUpperCase();
    if (!code) { setError("Please enter or select your order code."); return; }
    if (phone.replace(/[\s-]/g, "").length < 11) { setError("Please enter the mobile number used on the order."); return; }
    if (reason.trim().length < 3) { setError("Please tell us the reason."); return; }
    const items = selected
      ? selected.items.flatMap((i, idx) => {
          const line = lines[`${idx}`];
          if (!line?.checked) return [];
          return [{
            productId: i.id, variantId: i.variantId, size: i.size,
            qty: Math.min(Math.max(1, line.qty), i.qty),
            ...(type === "exchange" ? { exchangeSize: line.exchangeSize } : {}),
          }];
        })
      : [{
          productId: manualProduct, size: manualSize, qty: manualQty,
          ...(type === "exchange" ? { exchangeSize: manualExchange } : {}),
        }];
    if (!items.length) { setError("Select at least one item to return."); return; }
    setError(null); setDone(null); setSending(true);
    try {
      const created = await submitReturn({ orderCode: code, phone, type, reason, details, items });
      setDone(`Request received for ${created.orderCode} — status: ${created.status}. We will confirm the next step shortly.`);
      setRequests((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      fetchMyReturns().then((mine) => { if (mine.length) setRequests(mine); }).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your request. Try again.");
    } finally { setSending(false); }
  };

  return (
    <div className="rt">
      <form className="rt-form" onSubmit={submit} noValidate>
        <div className="rt-grid">
          <label>Order
            {orders.length ? (
              <select value={orderCode} onChange={(e) => setOrderCode(e.target.value)} aria-label="Select order">
                <option value="">Select an order…</option>
                {orders.map((o) => (
                  <option key={o.orderId} value={o.orderId}>{o.orderId} · {o.status}</option>
                ))}
              </select>
            ) : null}
            <input value={orderCode} onChange={(e) => setOrderCode(e.target.value)}
              placeholder="Order code (FAB-000000)" aria-label="Order code" />
          </label>
          <label>Mobile number on the order *
            <input value={phone} onChange={(e) => setPhone(e.target.value)}
              placeholder="017XXXXXXXX" inputMode="tel" autoComplete="tel" />
          </label>
        </div>

        <div className="rt-type" role="group" aria-label="Request type">
          {(["exchange", "return"] as const).map((t) => (
            <button key={t} type="button" className={type === t ? "on" : undefined}
              aria-pressed={type === t} onClick={() => setType(t)}>
              {t === "exchange" ? "Exchange size/colour" : "Return"}
            </button>
          ))}
        </div>

        {selected ? (
          <fieldset className="rt-items">
            <legend>Items from {selected.orderId}</legend>
            {selected.items.map((i, idx) => {
              const p = PRODUCTS.find((x) => x.id === i.id);
              const line = lines[`${idx}`] ?? { checked: true, qty: i.qty, exchangeSize: i.size };
              const set = (patch: Partial<LineState>) =>
                setLines((prev) => ({ ...prev, [`${idx}`]: { ...line, ...patch } }));
              return (
                <div key={idx} className="rt-line">
                  <label className="rt-check">
                    <input type="checkbox" checked={line.checked}
                      onChange={(e) => set({ checked: e.target.checked })} />
                    <span>{p?.name ?? i.id}{i.colour ? ` · ${i.colour}` : ""} · Size {i.size}</span>
                  </label>
                  <label>Qty
                    <input type="number" min={1} max={i.qty} value={line.qty}
                      onChange={(e) => set({ qty: Number(e.target.value) || 1 })} />
                  </label>
                  {type === "exchange" && (
                    <label>Exchange to size
                      <select value={line.exchangeSize}
                        onChange={(e) => set({ exchangeSize: e.target.value as Size })}>
                        {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              );
            })}
          </fieldset>
        ) : (
          <fieldset className="rt-items">
            <legend>Item to {type}</legend>
            <div className="rt-line">
              <label>Piece
                <select value={manualProduct} onChange={(e) => setManualProduct(e.target.value)}>
                  {PRODUCTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label>Size bought
                <select value={manualSize} onChange={(e) => setManualSize(e.target.value as Size)}>
                  {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>Qty
                <input type="number" min={1} max={99} value={manualQty}
                  onChange={(e) => setManualQty(Math.max(1, Number(e.target.value) || 1))} />
              </label>
              {type === "exchange" && (
                <label>Exchange to size
                  <select value={manualExchange} onChange={(e) => setManualExchange(e.target.value as Size)}>
                    {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              )}
            </div>
            <p className="rv-note">Tip: select a saved order above and its items fill in automatically.</p>
          </fieldset>
        )}

        <div className="rt-grid">
          <label>Reason *
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label>Details (optional)
            <input value={details} onChange={(e) => setDetails(e.target.value)}
              placeholder="Anything we should know?" />
          </label>
        </div>

        {error && <p className="rv-error" role="alert">{error}</p>}
        {done && <p className="rv-done" role="status">{done}</p>}
        <div className="rt-actions">
          <button type="submit" className="pg-cta" disabled={sending}>
            {sending ? "Sending…" : `Request ${type} →`}
          </button>
          <button type="button" className="pg-ghost" onClick={lookupGuest}>
            Check my request status
          </button>
          <Link href="/track-order" className="pg-textlink">Track your order →</Link>
        </div>
      </form>

      <div className="rt-list" aria-label="My return and exchange requests">
        <h3 className="display">My requests</h3>
        {requests.length === 0 ? (
          <p className="rv-note">No return/exchange requests yet. Requests you send will show here with their status.</p>
        ) : requests.map((r) => (
          <article key={r.id} className="rt-card">
            <div className="rt-card-head">
              <b>{r.orderCode}</b>
              <span className="rt-badge">{r.type}</span>
              <span className={`rt-status st-${r.status}`}>{r.status}</span>
              <small>{new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</small>
            </div>
            <p>{r.reason}{r.details ? ` — ${r.details}` : ""}</p>
            <ul>
              {(r.items ?? []).map((i, idx) => (
                <li key={idx}>
                  {(() => { try { return byId(i.productId).name; } catch { return i.productId; } })()}
                  {i.size ? ` · Size ${i.size}` : ""} × {i.qty}
                  {i.exchangeSize ? ` → exchange to ${i.exchangeSize}` : ""}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
