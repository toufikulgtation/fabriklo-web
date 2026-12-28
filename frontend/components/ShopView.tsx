"use client";

import { useEffect, useMemo, useState } from "react";
import { FILTERS, SIZES, type ProductVariant, type Size } from "@/lib/catalog";
import { useProducts } from "@/lib/use-storefront";
import { fetchStockDetail } from "@/lib/stock";
import SearchAutocomplete from "./SearchAutocomplete";
import { readWishlist } from "@/lib/store";
import SiteChrome, { PageHero } from "./SiteChrome";
import ProductCard from "./ProductCard";

type SortKey = "featured" | "price-low" | "price-high" | "name";

export default function ShopView() {
  const [cat, setCat] = useState<string>("All");
  const [colour, setColour] = useState("All");
  const [size, setSize] = useState<Size | "All">("All");
  const [sort, setSort] = useState<SortKey>("featured");
  const [query, setQuery] = useState("");
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [variantsMap, setVariantsMap] = useState<Record<string, ProductVariant[]>>({});

  const { products } = useProducts();
  useEffect(() => {
    if (!products.length) return;
    fetchStockDetail(products.map((p) => p.id)).then((d) => {
      if (d) setVariantsMap(d.variants);
    });
  }, [products]);
  useEffect(() => {
    setWishlist(readWishlist());
    const q = new URLSearchParams(window.location.search);
    const c = q.get("cat");
    if (c) setCat(c);
    const s = q.get("q");
    if (s) setQuery(s);
  }, []);

  const colours = useMemo(
    () => ["All", ...Array.from(new Set(products.map((p) => p.colourName)))],
    [products]
  );
  const categories = useMemo(
    () => Array.from(new Set([...FILTERS, ...products.map((p) => p.categoryLabel).filter((x): x is string => Boolean(x))])),
    [products]
  );

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = products.filter((p) =>
      (cat === "All" || p.cat === cat || p.categoryLabel === cat) &&
      (colour === "All" || p.colourName === colour) &&
      (!needle || `${p.name} ${p.cat} ${p.colourName} ${p.desc}`.toLowerCase().includes(needle))
    );
    const sorted = [...list];
    if (sort === "price-low") sorted.sort((a, b) => a.price - b.price);
    if (sort === "price-high") sorted.sort((a, b) => b.price - a.price);
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
  }, [products, cat, colour, query, sort]);

  const clear = () => { setCat("All"); setColour("All"); setSize("All"); setQuery(""); setSort("featured"); };

  return (
    <SiteChrome>
      <PageHero kicker="Drop 01 · The Collection" title="Shop the" accent="stitch"
        sub="Every piece in the drop — filter by colour and category, pick your size, and stitch it into your bag." />
      <section className="wrap pg-section">
        <div className="pg-toolbar">
          <div className="pg-pills" role="group" aria-label="Category">
            {categories.map((f) => (
              <button key={f} type="button" className={cat === f ? "on" : undefined}
                aria-pressed={cat === f} onClick={() => setCat(f)}>{f}</button>
            ))}
          </div>
          <div className="pg-search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg>
            <SearchAutocomplete value={query} onChange={setQuery} />
          </div>
        </div>

        <div className="pg-filterbar">
          <label>Colour
            <select value={colour} onChange={(e) => setColour(e.target.value)} aria-label="Filter by colour">
              {colours.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label>Size
            <select value={size} onChange={(e) => setSize(e.target.value as Size | "All")} aria-label="Preferred size">
              <option value="All">All sizes</option>
              {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label>Sort
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort products">
              <option value="featured">Featured</option>
              <option value="price-low">Price: Low to High</option>
              <option value="price-high">Price: High to Low</option>
              <option value="name">Name A–Z</option>
            </select>
          </label>
          <p className="pg-count-text" role="status">
            {results.length} {results.length === 1 ? "piece" : "pieces"}
            {size !== "All" ? ` · size ${size} preselected on cards` : ""}
          </p>
        </div>

        {results.length ? (
          <div className="pg-grid">
            {results.map((p) => (
              <ProductCard key={p.id} product={p} wished={wishlist.includes(p.id)} onWishChange={setWishlist} variants={variantsMap[p.id]} initialSize={size === "All" ? undefined : size} />
            ))}
          </div>
        ) : (
          <div className="pg-empty">
            <img src="/images/fabriklo-asset-091867.png" alt="" />
            <h2 className="display">No pieces match</h2>
            <p>Try another colour, category or search word — the drop is small but loud.</p>
            <button type="button" className="pg-cta" onClick={clear}>Clear all filters</button>
          </div>
        )}
      </section>
    </SiteChrome>
  );
}
