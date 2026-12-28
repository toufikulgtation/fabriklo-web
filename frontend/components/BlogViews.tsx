"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import SiteChrome, { PageHero } from "@/components/SiteChrome";
import ProductCard from "@/components/ProductCard";
import { POSTS, type BlogPost } from "@/lib/blog";
import { useProducts } from "@/lib/use-storefront";
import { byId } from "@/lib/catalog";
import { readWishlist } from "@/lib/store";
import { fetchBlogPost, fetchBlogPosts } from "@/lib/storefront";
import Image from "next/image";

function Card({p, big}:{p:BlogPost; big?:boolean}){
 return <article className={`blog-card${big?" blog-card-big":""}`}>
  <Link href={`/blog/${p.slug}`} className="blog-media" aria-label={p.title}>
   <Image src={p.img} alt={p.title} width={900} height={620} sizes="(max-width:640px) 100vw, (max-width:1100px) 50vw, 420px" loading="lazy" />
   <span className="blog-cat" style={{background:p.colour}}>{p.cat}</span>
  </Link>
  <div className="blog-body">
   <small>{p.date} · {p.read}</small>
   <Link href={`/blog/${p.slug}`}><h2>{p.title}</h2></Link>
   <p>{p.excerpt}</p>
   <Link className="pg-textlink" href={`/blog/${p.slug}`}>Read story →</Link>
  </div>
 </article>;
}

export function BlogList(){
 const [cat,setCat]=useState<string>("All");
 const [allPosts,setAllPosts]=useState<readonly BlogPost[]>(POSTS);
 // API list wins (even when empty); seeded posts only when API offline (null).
 useEffect(()=>{ fetchBlogPosts().then((api)=>{ if(api!==null) setAllPosts(api); }); },[]);
 const cats=["All",...Array.from(new Set(allPosts.map(p=>p.cat)))];
 const posts = cat==="All"?allPosts:allPosts.filter(p=>p.cat===cat);
 return <SiteChrome>
  <PageHero kicker="The Stitch Journal" title="Stories in" accent="colour." sub="Styling notes, fit guides and fabric care from the Fabriklo studio. Short reads, honest advice, no noise." />
  <section className="pg-section"><div className="wrap">
   <div className="pg-toolbar"><div className="pg-pills" role="group" aria-label="Blog category">
    {cats.map(c=><button key={c} type="button" className={cat===c?"on":undefined} aria-pressed={cat===c} onClick={()=>setCat(c)}>{c}</button>)}
   </div><span className="pg-count-text">{posts.length} {posts.length===1?"story":"stories"}</span></div>
   {posts.length ? <div className="blog-grid">{posts.map((p,i)=><Card key={p.slug} p={p} big={cat==="All"&&i===0} />)}</div>
   : <div className="pg-empty"><h2 className="display">No stories yet</h2><p>New styling notes are on the way — check back soon.</p></div>}
   <div className="blog-cta"><div><span className="label">Wear the story</span><h2 className="display">Read it. Then wear it.</h2><p>Every guide links the pieces it talks about, so you can go from idea to outfit in one click.</p></div><div className="fr-cta-actions"><Link className="pg-cta" href="/shop">Shop the drop</Link><Link className="pg-ghost" href="/fit-room">Open Fit Room</Link></div></div>
  </div></section>
 </SiteChrome>;
}

export function BlogDetail({post:localPost}:{post:BlogPost}){
 const [wish,setWish]=useState<string[]>([]);
 const [post,setPost]=useState<BlogPost>(localPost);
 const [allPosts,setAllPosts]=useState<readonly BlogPost[]>(POSTS);
 useProducts(); // register backend products for "Shop the pieces"
 useEffect(()=>{setWish(readWishlist());
  fetchBlogPost(localPost.slug).then((api)=>{ if(api) setPost(api); });
  fetchBlogPosts().then((api)=>{ if(api!==null) setAllPosts(api); });
 },[localPost.slug]);
 const related=allPosts.filter(p=>p.slug!==post.slug&&(p.cat===post.cat)).concat(allPosts.filter(p=>p.slug!==post.slug&&p.cat!==post.cat)).slice(0,3);
 return <SiteChrome>
  <section className="blog-hero" style={{background:post.colour}}><div className="wrap">
   <Link className="blog-back" href="/blog">← All stories</Link>
   <span className="blog-cat blog-cat-static">{post.cat}</span>
   <h1 className="display">{post.title}</h1>
   <p>{post.date} · {post.read} · Fabriklo Studio</p>
   <div className="pg-stitch" aria-hidden="true" />
  </div></section>
  <section className="pg-section"><div className="wrap blog-article-wrap">
   <Image className="blog-cover" src={post.img} alt={post.title} width={1400} height={800} sizes="(max-width:900px) 100vw, 900px" priority />
   <article className="blog-article">
    <p className="blog-lead">{post.excerpt}</p>
    {post.body.map((para,i)=><p key={i}>{para}</p>)}
    {post.tips.length>0 && <div className="blog-tips"><h2>Quick stitch notes</h2><ul>{post.tips.map(t=><li key={t}>{t}</li>)}</ul></div>}
   </article>
   {post.productIds.length>0 && <>
   <h2 className="display cl-sub">Shop the pieces</h2>
   <div className="pg-grid cl-pieces">{post.productIds.map(id=>{const pr=byId(id);return <ProductCard key={id} product={pr} wished={wish.includes(id)} onWishChange={setWish} />;})}</div>
   </>}
   <h2 className="display cl-sub">Keep reading</h2>
   <div className="blog-grid blog-grid-3">{related.map(p=><Card key={p.slug} p={p} />)}</div>
  </div></section>
 </SiteChrome>;
}
