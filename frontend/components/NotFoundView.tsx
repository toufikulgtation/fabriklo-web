"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SiteChrome from "@/components/SiteChrome";
import ProductCard from "@/components/ProductCard";
import { PRODUCTS } from "@/lib/catalog";
import { readWishlist } from "@/lib/store";
const POPULAR=["tee","hoodie","overshirt","polo"];
export default function NotFoundView(){
 const router=useRouter(); const [q,setQ]=useState(""); const [wish,setWish]=useState<string[]>([]);
 useEffect(()=>{setWish(readWishlist());},[]);
 const search=(e:React.FormEvent)=>{e.preventDefault(); router.push(q.trim()?`/shop?q=${encodeURIComponent(q.trim())}`:"/shop");};
 return <SiteChrome>
  <section className="nf-hero"><div className="wrap nf-inner">
   <span className="label nf-kicker">Lost stitch</span>
   <div className="display nf-404" aria-label="404">4<em>0</em>4</div>
   <h1 className="display">This page came unstitched.</h1>
   <p>The link may be old, or the piece moved. Search the drop, head to the shop, or go back home — the colour is still here.</p>
   <form className="nf-search" onSubmit={search} role="search">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg>
    <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search tees, hoodies, colours…" aria-label="Search products" />
    <button type="submit">Search</button>
   </form>
   <div className="pg-cta-row">
    <Link className="pg-cta" href="/shop">Shop the drop</Link>
    <Link className="pg-ghost" href="/">Back home</Link>
    <Link className="pg-ghost" href="/categories">Categories</Link>
   </div>
  </div></section>
  <section className="pg-section"><div className="wrap">
   <span className="label" style={{color:"var(--red)"}}>Popular right now</span>
   <h2 className="display cl-sub" style={{marginTop:10}}>Start with a favourite</h2>
   <div className="pg-grid">{POPULAR.map(id=>{const p=PRODUCTS.find(x=>x.id===id)!;return <ProductCard key={id} product={p} wished={wish.includes(id)} onWishChange={setWish} />;})}</div>
  </div></section>
 </SiteChrome>;
}
