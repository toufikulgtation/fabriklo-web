"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SiteChrome, { PageHero } from "./SiteChrome";
import FitRoom from "./FitRoom";
import TryOnYourself from "./TryOnYourself";
import { bagCount } from "@/lib/store";
import { animateAddToBag } from "@/lib/fly-to-bag";
import { byId } from "@/lib/catalog";

const STEPS = [
  { n: "01", colour: "#EF3F37", title: "Pick your model", text: "Switch male / female and start from a clean base look." },
  { n: "02", colour: "#0A624A", title: "Try pieces on", text: "Tap tops, layers, bottoms and accessories — the worn photo changes instantly." },
  { n: "03", colour: "#B71E48", title: "Style a full fit", text: "Shuffle a curated outfit, tweak any piece, check the complete-fit price." },
  { n: "04", colour: "#171544", title: "Bag the look", text: "Add one piece or the whole fit to your bag in your size." },
];

export default function FitRoomPage() {
  const router = useRouter();
  const [count, setCount] = useState(0);
  const [toast, setToast] = useState("");
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const sync = () => setCount(bagCount());
    sync();
    window.addEventListener("fabriklo-store", sync);
    return () => window.removeEventListener("fabriklo-store", sync);
  }, []);

  const showToast = useCallback((message: string, boldPrefix?: string) => {
    setToast(boldPrefix ? `${boldPrefix} ${message}` : message);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(""), 2800);
  }, []);

  const handleAddBatch = useCallback(async (opts: {
    entries: Array<{ id: string; size: import("@/lib/catalog").Size; qty?: number; sourceEl: Element | null; onDetach?: () => void }>;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
    addingLabel?: string;
    doneLabel?: string;
  }) => {
    const first = opts.entries[0];
    const ok = await animateAddToBag(
      opts.entries.map((e) => ({
        id: e.id, size: e.size, qty: e.qty ?? 1,
        sourceEl: e.sourceEl, imgSrc: byId(e.id).img, onDetach: e.onDetach,
      })),
      {
        button: opts.button, labelEl: opts.labelEl,
        addingLabel: opts.addingLabel, doneLabel: opts.doneLabel,
        ...(first ? { toastLabel: `${byId(first.id).name} · ${first.size}` } : {}),
      }
    );
    setCount(bagCount());
    return ok;
  }, []);

  return (
    <SiteChrome>
      <PageHero kicker="Fit Room — Try before you bag" title="THE FIT" accent="ROOM." sub="See every piece worn, build a complete outfit, and bag the whole look in one tap." />
      <section className="pg-section fr-steps-wrap">
        <div className="wrap">
          <div className="fr-steps">
            {STEPS.map((s) => (
              <article key={s.n} className="fr-step" style={{ borderColor: s.colour }}>
                <span style={{ background: s.colour }}>{s.n}</span>
                <h2>{s.title}</h2>
                <p>{s.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <FitRoom bagCount={count} onOpenBag={() => router.push("/cart")} onToast={showToast} onAddBatchWithBagDrop={handleAddBatch} />
      <TryOnYourself />
      <section className="pg-section">
        <div className="wrap">
          <div className="fr-cta">
            <div>
              <span className="label">Love the fit?</span>
              <h2 className="display">BAG IT. WEAR IT. <em>IT'S YOU.</em></h2>
              <p>Your outfit summary and complete-fit price are inside the Fit Room above — add the whole look, then checkout with cash on delivery.</p>
            </div>
            <div className="fr-cta-actions">
              <Link className="pg-cta" href="/cart">View Bag →</Link>
              <Link className="pg-ghost" href="/lookbook">See Lookbook</Link>
              <Link className="pg-ghost" href="/shop">Shop All</Link>
            </div>
          </div>
        </div>
      </section>
      {toast && <div className="bag-toast on" role="status">{toast}</div>}
    </SiteChrome>
  );
}
