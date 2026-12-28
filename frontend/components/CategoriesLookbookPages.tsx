"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CATS, LOOKS, LOOKBOOK_ITEMS, byId, formatTaka, type Product } from "@/lib/catalog";
import { useProducts } from "@/lib/use-storefront";
import { readWishlist } from "@/lib/store";
import { animateAddToBag } from "@/lib/fly-to-bag";
import SiteChrome, { PageHero } from "./SiteChrome";
import ProductCard from "./ProductCard";
import Image from "next/image";

function useWishlist() {
  const [wish, setWish] = useState<string[]>([]);
  useEffect(() => { setWish(readWishlist()); }, []);
  return { wish, setWish };
}

function buildDoors(products: Product[]) {
  const inCat = (...cats: string[]) =>
    products.filter((p) => cats.includes(p.cat) || (p.categoryLabel ? cats.includes(p.categoryLabel) : false));
  return [
    { id: "tops", name: "Tops", note: "Tees · Polos · Knits", colour: "#EF3F37", img: CATS[0].img, items: inCat("Tops") },
    { id: "layers", name: "Layers", note: "Hoodies · Overshirts", colour: "#171544", img: CATS[1].img, items: inCat("Layers") },
    { id: "bottoms-more", name: "Bottoms & More", note: "Cargos · Accessories", colour: "#0A624A", img: CATS[3].img, items: inCat("Bottoms", "Accessories") },
    { id: "new-mood", name: "New Mood", note: "Fresh colour stories", colour: "#B71E48", img: CATS[2].img, items: [...products] },
  ];
}

const BANNERS = [
  { colour: "#EF3F37", title: "Signal first.", text: "One loud colour, everything else quiet. That is the Fabriklo way in.", href: "/shop?cat=Tops" },
  { colour: "#0A624A", title: "Layer it your way.", text: "Overshirt over polo, hoodie under denim — stitch holds every combination.", href: "/fit-room" },
  { colour: "#171544", title: "Not for everyone.", text: "Always for you. Pick the piece that already feels like yours.", href: "/shop" },
];

export function CategoriesPage() {
  const { wish, setWish } = useWishlist();
  const { products } = useProducts();
  const DOORS = buildDoors(products);
  return (
    <SiteChrome>
      <PageHero kicker="Categories — Pick your colour" title="PICK YOUR" accent="COLOUR." sub="Four doors, one stitch. Walk through the colour that feels like you — every piece inside is ready to bag." />
      <section className="pg-section cl-top">
        <div className="wrap">
          <div className="cl-doors" role="navigation" aria-label="Category doors">
            {DOORS.map((d, i) => (
              <a key={d.id} href={`#${d.id}`} className="cl-door" style={{ background: d.colour }}>
                <Image src={d.img} alt="" width={800} height={1000} sizes="(max-width:640px) 50vw, 25vw" loading={i ? "lazy" : "eager"} />
                <span className="cl-door-shade" aria-hidden="true" />
                <span className="cl-door-count">{d.items.length} pieces</span>
                <span className="cl-door-body">
                  <strong>{d.name}</strong>
                  <small>{d.note}</small>
                  <em>Enter →</em>
                </span>
              </a>
            ))}
          </div>
          <nav className="cl-chips" aria-label="Jump to category">
            {DOORS.map((d) => (
              <a key={d.id} href={`#${d.id}`}><i style={{ background: d.colour }} />{d.name}<span>{d.items.length}</span></a>
            ))}
            <Link href="/shop">All products →</Link>
          </nav>
        </div>
      </section>
      {DOORS.map((d, di) => (
        <div key={d.id}>
          <section className="cl-cat" id={d.id}>
            <div className="wrap">
              <div className="cl-cat-head">
                <span className="cl-cat-num" style={{ color: d.colour }}>0{di + 1}</span>
                <div>
                  <h2 className="display">{d.name}</h2>
                  <p>{d.note} — {d.items.length} pieces, stitched in colour.</p>
                </div>
                <Link className="pg-ghost" href={d.id === "new-mood" ? "/shop" : `/shop?cat=${d.id === "bottoms-more" ? "Bottoms" : d.name}`}>Shop {d.name} →</Link>
              </div>
              <div className="pg-grid cl-grid">
                {d.items.map((p: Product) => (
                  <ProductCard key={`${d.id}-${p.id}`} product={p} wished={wish.includes(p.id)} onWishChange={setWish} />
                ))}
              </div>
            </div>
          </section>
          {BANNERS[di] && (
            <section className="wrap">
              <div className="cl-banner" style={{ background: BANNERS[di].colour }}>
                <h3 className="display">{BANNERS[di].title}</h3>
                <p>{BANNERS[di].text}</p>
                <Link href={BANNERS[di].href}>Explore →</Link>
              </div>
            </section>
          )}
        </div>
      ))}
    </SiteChrome>
  );
}

export function LookbookPage() {
  const { wish, setWish } = useWishlist();
  const { products } = useProducts();
  const [active, setActive] = useState(0);
  const [added, setAdded] = useState(false);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ down: boolean; x: number; left: number }>({ down: false, x: 0, left: 0 });
  const look = LOOKS[active];
  const pieces = look.pieces.map((pc) => byId(pc.id));
  const total = pieces.reduce((s, p) => s + p.price, 0);

  const addWhole = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const stage = e.currentTarget.closest(".cl-look-stage");
    setAdded(true);
    await animateAddToBag(
      pieces.map((p) => ({
        id: p.id, size: "M" as const, qty: 1,
        sourceEl: stage?.querySelector("img") ?? e.currentTarget, imgSrc: p.img,
      })),
      {
        button: e.currentTarget,
        toastLabel: `${look.title} — whole look`,
      }
    );
    window.setTimeout(() => setAdded(false), 2000);
  };

  return (
    <SiteChrome>
      <PageHero kicker="Lookbook — On the street" title="WORN" accent="YOUR WAY." sub="Real colour stories from the street. Pick a look, take the pieces, or build your own in the Fit Room." />
      <section className="pg-section cl-top">
        <div className="wrap">
          <div className="cl-look-tabs" role="tablist" aria-label="Looks">
            {LOOKS.map((l, i) => (
              <button key={l.title} role="tab" aria-selected={active === i} className={active === i ? "on" : undefined} onClick={() => setActive(i)}>
                <span>0{i + 1}</span>{l.title}
              </button>
            ))}
          </div>
          <div className="cl-look-stage" style={{ background: look.bg }}>
            <Image src={look.img} alt={`${look.title} look`} width={1400} height={900} sizes="(max-width:900px) 100vw, 1200px" loading="lazy" />
            {look.pieces.map((pc, i) => (
              <span key={pc.id} className="cl-pin" style={{ left: `${pc.x}%`, top: `${pc.y}%` }} aria-hidden="true">{i + 1}</span>
            ))}
            <div className="cl-look-copy">
              <span>{look.kicker}</span>
              <h2 className="display">{look.title}</h2>
              <p>{look.desc}</p>
              <strong>Complete set {formatTaka(total)}</strong>
              <button type="button" className="cl-whole" onClick={addWhole}>{added ? "In Bag ✓" : "Add Whole Look"}</button>
            </div>
          </div>
          <h3 className="cl-sub display">Shop the pieces</h3>
          <div className="pg-grid cl-grid cl-pieces">
            {pieces.map((p) => (
              <ProductCard key={`${look.title}-${p.id}`} product={p} wished={wish.includes(p.id)} onWishChange={setWish} />
            ))}
          </div>
        </div>
      </section>
      <section className="cl-gallery-sec">
        <div className="wrap">
          <span className="label pg-kicker">The gallery</span>
          <h2 className="display cl-gallery-title">ON THE <em>STREET</em></h2>
          <div className="cl-gallery">
            {LOOKBOOK_ITEMS.map((it, i) => (
              <figure key={it.cap + i} className={`cl-frame f${i % 4}`}>
                <Image src={it.img} alt={it.cap} width={700} height={900} sizes="(max-width:640px) 50vw, 33vw" loading="lazy" />
                <figcaption>{it.cap}</figcaption>
              </figure>
            ))}
            <div className="cl-frame cl-frame-cta">
              <h3 className="display">Your look next.</h3>
              <p>Mix any top, layer and bottom in the Fit Room and see it on a model.</p>
              <Link href="/#fit">Open Fit Room →</Link>
            </div>
          </div>
        </div>
      </section>
      <section className="cl-strip-sec">
        <div className="wrap">
          <div className="cl-strip-head">
            <h3 className="display">Drag the rail</h3>
            <span>Drag sideways →</span>
          </div>
        </div>
        <div className="cl-strip" ref={stripRef}
          onPointerDown={(e) => { drag.current = { down: true, x: e.clientX, left: stripRef.current?.scrollLeft ?? 0 }; }}
          onPointerMove={(e) => { if (drag.current.down && stripRef.current) stripRef.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x); }}
          onPointerUp={() => { drag.current.down = false; }} onPointerLeave={() => { drag.current.down = false; }}>
          {products.map((p) => (
            <Link key={p.id} href={`/products/${p.id}`} className="cl-strip-item" draggable={false}>
              <Image src={p.img} alt={p.name} width={400} height={400} sizes="200px" loading="lazy" draggable={false} />
              <strong>{p.name}</strong>
              <span>{formatTaka(p.price)}</span>
            </Link>
          ))}
        </div>
        <div className="wrap cl-outfit">
          <div>
            <h3 className="display">Build your own outfit</h3>
            <p>Try every piece on a model, swap colours, then bag the full fit in one go.</p>
          </div>
          <div className="cl-outfit-actions">
            <Link className="pg-cta" href="/#fit">Open Fit Room</Link>
            <Link className="pg-ghost" href="/categories">Browse Categories</Link>
          </div>
        </div>
      </section>
    </SiteChrome>
  );
}
