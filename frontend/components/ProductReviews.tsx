"use client";

import { useEffect, useState } from "react";
import { fetchReviews, submitReview, type Review, type ReviewSummary } from "@/lib/storefront";
import { readProfile, readUser } from "@/lib/store";

function Stars({ value, onPick }: { value: number; onPick?: (v: number) => void }) {
  return (
    <span className="rv-stars" role={onPick ? "radiogroup" : undefined} aria-label={onPick ? "Your rating" : `Rated ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => onPick ? (
        <button key={n} type="button" role="radio" aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? "s" : ""}`}
          className={n <= value ? "on" : undefined} onClick={() => onPick(n)}>★</button>
      ) : (
        <span key={n} className={n <= Math.round(value) ? "on" : undefined} aria-hidden="true">★</span>
      ))}
    </span>
  );
}

export default function ProductReviews({ productId, productName }: { productId: string; productName: string }) {
  const [items, setItems] = useState<Review[]>([]);
  const [summary, setSummary] = useState<ReviewSummary>({ count: 0, average: 0 });
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [name, setName] = useState("");
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [orderCode, setOrderCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const u = readUser();
    if (u) setName(readProfile(u).name || u.name);
    fetchReviews(productId).then((r) => {
      if (r) { setItems(r.items); setSummary(r.summary); }
      else setOffline(true);
      setLoaded(true);
    });
  }, [productId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (name.trim().length < 2) { setError("Please enter your name."); return; }
    if (rating < 1 || rating > 5) { setError("Please pick a star rating."); return; }
    if (body.trim().length < 3) { setError("Please write a short review."); return; }
    setError(null); setSending(true);
    try {
      const r = await submitReview({ productId, name, rating, title, body, orderCode });
      setDone(r.message || "Thanks! Your review is waiting for approval — it will appear here once approved.");
      setRating(0); setTitle(""); setBody(""); setOrderCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit your review. Try again.");
    } finally { setSending(false); }
  };

  return (
    <section className="rv" aria-label={`Reviews for ${productName}`}>
      <div className="rv-head">
        <div>
          <span className="label">Worn &amp; rated</span>
          <h2 className="display">Reviews</h2>
        </div>
        {summary.count > 0 && (
          <div className="rv-summary">
            <strong>{summary.average.toFixed(1)}</strong>
            <Stars value={summary.average} />
            <small>{summary.count} approved review{summary.count === 1 ? "" : "s"}</small>
          </div>
        )}
      </div>

      {!loaded ? <p className="rv-note">Loading reviews…</p>
        : offline ? <p className="rv-note">Reviews are unavailable right now — check back soon.</p>
        : items.length === 0 ? <p className="rv-note">No approved reviews yet. Be the first to rate this piece.</p>
        : (
          <div className="rv-list">
            {items.map((r) => (
              <article key={r.id} className="rv-card">
                <div className="rv-card-head">
                  <b>{r.customerName}</b>
                  <Stars value={r.rating} />
                  <small>{new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</small>
                </div>
                {r.title && <h3>{r.title}</h3>}
                <p>{r.body}</p>
              </article>
            ))}
          </div>
        )}

      <form className="rv-form" onSubmit={submit} noValidate>
        <h3 className="display">Rate this piece</h3>
        <div className="rv-grid">
          <label>Your name *
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Toufikul" autoComplete="name" />
          </label>
          <label>Order code (optional, for verified buyer)
            <input value={orderCode} onChange={(e) => setOrderCode(e.target.value)} placeholder="FAB-000000" />
          </label>
        </div>
        <div className="rv-rating"><span>Your rating *</span><Stars value={rating} onPick={setRating} /></div>
        <label>Title (optional)
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Fits exactly like the photos" maxLength={160} />
        </label>
        <label>Your review *
          <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)}
            placeholder="Fabric, fit, stitching — how did it wear?" maxLength={2000} />
        </label>
        {error && <p className="rv-error" role="alert">{error}</p>}
        {done && <p className="rv-done" role="status">{done}</p>}
        <button type="submit" className="pg-cta" disabled={sending}>
          {sending ? "Sending…" : "Submit review →"}
        </button>
        <p className="rv-note">Reviews appear after a quick approval check.</p>
      </form>
    </section>
  );
}
