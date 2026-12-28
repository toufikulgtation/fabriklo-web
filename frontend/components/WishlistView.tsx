"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { byId } from "@/lib/catalog";
import { useProducts } from "@/lib/use-storefront";
import { readWishlist, writeWishlist } from "@/lib/store";
import SiteChrome, { PageHero } from "./SiteChrome";
import ProductCard from "./ProductCard";
import RecentlyViewed from "./RecentlyViewed";


export default function WishlistView() {
  useProducts(); // registers backend products for byId()
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [shared, setShared] = useState<string[] | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    setWishlist(readWishlist());
    const list = new URLSearchParams(window.location.search).get("list");
    if (list) {
      const ids = [...new Set(list.split(",").map((s) => s.trim()).filter(Boolean))];
      setShared(ids);
    }
    setHydrated(true);
  }, []);

  const shareUrl = wishlist.length && typeof window !== "undefined"
    ? `${window.location.origin}/wishlist?list=${wishlist.join(",")}` : "";
  const copyShare = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied("Share link copied — anyone with it sees this wishlist.");
    } catch {
      setCopied("Copy the link from the box above to share it.");
    }
  };
  const importShared = () => {
    if (!shared) return;
    const merged = [...new Set([...readWishlist(), ...shared])];
    writeWishlist(merged);
    setWishlist(merged);
    setShared(null);
    window.history.replaceState(null, "", "/wishlist");
    setCopied("Shared pieces added to your wishlist.");
  };

  return (
    <SiteChrome>
      <PageHero kicker="Wishlist" title="Saved for" accent="you"
        sub="The pieces you could not stop thinking about. Move them to your bag whenever you are ready." />
      <section className="wrap pg-section">
        {shared !== null && (
          <div className="wl-share" role="status">
            <strong>Shared wishlist ({shared.length} {shared.length === 1 ? "piece" : "pieces"})</strong>
            <button type="button" className="pg-cta" onClick={importShared} disabled={!shared.length}>
              Add all to my wishlist
            </button>
            <button type="button" className="pg-ghost" onClick={() => setShared(null)}>Just browsing</button>
          </div>
        )}
        {shared !== null && shared.length > 0 && (
          <div className="pg-grid" style={{ marginBottom: 40 }}>
            {shared.map((id) => (
              <ProductCard key={`shared-${id}`} product={byId(id)}
                wished={wishlist.includes(id)} onWishChange={setWishlist} />
            ))}
          </div>
        )}

        <h2 className="display">Your wishlist</h2>
        {wishlist.length > 0 && (
          <div className="wl-share">
            <input readOnly value={shareUrl} aria-label="Wishlist share link"
              onFocus={(e) => e.target.select()} />
            <button type="button" className="pg-cta" onClick={copyShare}>Copy share link</button>
          </div>
        )}
        {copied && <p className="rv-done" role="status">{copied}</p>}

        {hydrated && wishlist.length === 0 ? (
          <div className="pg-empty">
            <img src="/images/fabriklo-asset-091867.png" alt="" />
            <h2 className="display">Nothing saved yet</h2>
            <p>Tap the heart on any piece in the shop and it will wait for you here.</p>
            <Link href="/shop" className="pg-cta">Browse the drop →</Link>
          </div>
        ) : (
          <>
            <p className="pg-count-text" role="status">{wishlist.length} saved {wishlist.length === 1 ? "piece" : "pieces"}</p>
            <div className="pg-grid">
              {wishlist.map((id) => (
                <ProductCard key={id} product={byId(id)} wished onWishChange={setWishlist} />
              ))}
            </div>
          </>
        )}
        <RecentlyViewed />
      </section>
    </SiteChrome>
  );
}
