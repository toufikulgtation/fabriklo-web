"use client";

import { useEffect, useState } from "react";
import { byId } from "@/lib/catalog";
import { readRecentlyViewed, readWishlist } from "@/lib/store";
import ProductCard from "./ProductCard";

/** Recently viewed pieces (localStorage). Renders nothing when empty. */
export default function RecentlyViewed({ excludeId, title = "Recently viewed" }: {
  excludeId?: string; title?: string;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const [wish, setWish] = useState<string[]>([]);
  useEffect(() => {
    setIds(readRecentlyViewed().filter((id) => id !== excludeId).slice(0, 4));
    setWish(readWishlist());
  }, [excludeId]);
  if (!ids.length) return null;
  return (
    <section className="rv-recent" aria-label={title}>
      <span className="label">Still thinking about these?</span>
      <h2 className="display">{title}</h2>
      <div className="pg-grid">
        {ids.map((id) => (
          <ProductCard key={id} product={byId(id)} wished={wish.includes(id)} onWishChange={setWish} />
        ))}
      </div>
    </section>
  );
}
