"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import SiteChrome, { PageHero } from "@/components/SiteChrome";
import { sendContactMessage } from "@/lib/storefront";
import ReturnsPanel from "@/components/ReturnsPanel";

const SIZES=[
["S","38","27","17.5"],["M","40","28","18.5"],["L","42","29","19.5"],["XL","44","30","20.5"],["XXL","46","31","21.5"]];
export function SizeGuide(){return(<SiteChrome><PageHero kicker="Help — Size Guide" title="Find your" accent="fit" sub="Fabriklo pieces are cut boxy and relaxed. Between sizes? Size down for a clean fit, stay true for the oversized look."/>
<section className="pg-section"><div className="wrap info-grid">
<div className="pg-panel info-table-wrap"><h2 className="pg-panel-title">Tops & Layers (inches)</h2><table className="info-table"><thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Shoulder</th></tr></thead><tbody>{SIZES.map(r=><tr key={r[0]}><td><b>{r[0]}</b></td><td>{r[1]}"</td><td>{r[2]}"</td><td>{r[3]}"</td></tr>)}</tbody></table><p className="info-note">Bottoms follow waist size in inches (28–36). Sneakers follow UK sizing. Measurements may vary by 0.5 inch between pieces.</p></div>
<div className="info-stack">{[["01","Chest","Measure around the fullest part of your chest, tape flat under your arms."],["02","Length","From the highest point of the shoulder straight down to the hem."],["03","Compare","Lay a tee you love flat and compare its numbers with the table."]].map(c=><article className="info-card" key={c[0]}><span>{c[0]}</span><h3>{c[1]}</h3><p>{c[2]}</p></article>)}</div>
</div><div className="wrap pg-cta-row"><Link className="pg-cta" href="/shop">Shop your size</Link><Link className="pg-ghost" href="/faq">Fit questions</Link></div></section></SiteChrome>)}

export function Delivery(){const cards=[["Inside Dhaka","৳60","1–2 working days. Order before 4 PM for next-day dispatch."],["Outside Dhaka","৳120","2–4 working days, delivered across Bangladesh by courier."],["Cash on Delivery","Pay at your door","Check your piece first, then pay in cash. bKash and card also accepted at checkout."]];return(<SiteChrome><PageHero kicker="Help — Delivery" title="To your" accent="door" sub="Simple delivery charges, honest timelines, and cash on delivery everywhere in Bangladesh."/>
<section className="pg-section"><div className="wrap"><div className="info-cards">{cards.map(c=><article className="info-card big" key={c[0]}><h3>{c[0]}</h3><strong>{c[1]}</strong><p>{c[2]}</p></article>)}</div>
<div className="pg-panel info-steps"><h2 className="pg-panel-title">How it works</h2>{[["Order placed","You get an order code instantly on the success page."],["We stitch & pack","Your piece is checked, folded and sealed with the stitch tag."],["Courier calls you","Keep your phone close — the rider confirms before arriving."],["Pay & wear","Pay cash on delivery, or prepay by bKash/card."]].map((s,i)=><div className="info-step" key={s[0]}><span>{i+1}</span><div><b>{s[0]}</b><p>{s[1]}</p></div></div>)}</div>
<div className="pg-cta-row"><Link className="pg-cta" href="/track-order">Track your order</Link><Link className="pg-ghost" href="/shop">Continue shopping</Link></div></div></section></SiteChrome>)}

export function Returns(){return(<SiteChrome><PageHero kicker="Help — Returns" title="7-day" accent="exchange" sub="Wrong size or colour? Exchange within 7 days of delivery. No drama, just the right fit."/>
<section className="pg-section"><div className="wrap info-grid">
<div className="pg-panel"><h2 className="pg-panel-title">Exchange process</h2>{[["Tell us","Use the form below with your order code and the size/colour you want instead."],["Pack it back","Keep tags on, fold it as it arrived, hand it to our courier."],["We swap it","Once checked, your new piece ships out — exchange delivery inside Dhaka is free."]].map((s,i)=><div className="info-step" key={s[0]}><span>{i+1}</span><div><b>{s[0]}</b><p>{s[1]}</p></div></div>)}</div>
<div className="info-stack"><article className="info-card"><h3>Conditions</h3><p>Unworn, unwashed, tags attached, within 7 days of delivery. One exchange per order.</p></article><article className="info-card"><h3>Damaged or wrong item?</h3><p>That is on us. We replace it or refund in full, including delivery charge.</p></article><article className="info-card"><h3>Refunds</h3><p>Approved refunds go back by bKash or bank within 3–5 working days.</p></article></div>
</div><div className="wrap" style={{marginTop:32}}><h2 className="display">Request a return or exchange</h2><ReturnsPanel/></div>
<div className="wrap pg-cta-row"><Link className="pg-ghost" href="/size-guide">Check size guide</Link><Link className="pg-ghost" href="/track-order">Track your order</Link></div></section></SiteChrome>)}

const FAQS=[
["How do I place an order?","Pick your piece and size, add it to your bag, then checkout with your name, phone and address. You will get an order code instantly."],
["Do you offer cash on delivery?","Yes — pay in cash when your order arrives, anywhere in Bangladesh. bKash and card are also accepted."],
["What are the delivery charges?","Inside Dhaka ৳60 (1–2 working days), outside Dhaka ৳120 (2–4 working days)."],
["How do Fabriklo sizes fit?","Boxy and relaxed. Check the size guide table — between sizes, size down for a clean fit."],
["Can I exchange a size?","Yes, within 7 days of delivery if the piece is unworn with tags attached. See the returns page."],
["How do I track my order?","Use your order code and phone number on the track-order page."],
["Is there a promo code?","Promo codes are announced on our socials and drops — enter yours at checkout and the discount applies instantly if valid."],
["What if my item arrives damaged?","We replace it or refund in full including delivery — contact us with your order code."],
["Do I need an account to order?","No, guest checkout works. An account keeps your orders, wishlist and address saved."],
["Where is Fabriklo based?","Fabriklo is a GTATION in-house clothing label, based in Uttara, Dhaka."]];
export function Faq(){const[open,setOpen]=useState(0);return(<SiteChrome><PageHero kicker="Help — FAQ" title="Questions," accent="answered" sub="Everything about ordering, delivery, sizing and exchanges — in one place."/>
<section className="pg-section"><div className="wrap pg-narrow"><div className="faq-list">{FAQS.map((f,i)=><div className={"faq-item"+(open===i?" open":"")} key={f[0]}><button aria-expanded={open===i} onClick={()=>setOpen(open===i?-1:i)}><span>{f[0]}</span><b>{open===i?"−":"+"}</b></button>{open===i&&<p>{f[1]}</p>}</div>)}</div>
<div className="pg-cta-row"><Link className="pg-cta" href="/contact">Still need help?</Link></div></div></section></SiteChrome>)}

export function Contact(){const[form,setForm]=useState({name:"",email:"",phone:"",topic:"Order help",msg:""});const[err,setErr]=useState("");const[done,setDone]=useState(false);const[busy,setBusy]=useState(false);
const submit=async(e:FormEvent)=>{e.preventDefault();if(form.name.trim().length<2)return setErr("Please enter your name.");if(form.email.trim()&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()))return setErr("Enter a valid email address, or leave it blank.");if(!/^(\+?880|0)1[3-9]\d{8}$/.test(form.phone.replace(/[\s-]/g,"")))return setErr("Enter a valid Bangladeshi mobile number.");if(form.msg.trim().length<10)return setErr("Tell us a little more (at least 10 characters).");if(busy)return;setErr("");setBusy(true);try{await sendContactMessage({name:form.name,email:form.email,phone:form.phone,subject:form.topic,message:form.msg});setDone(true)}catch(ex){setErr(ex instanceof Error?ex.message:"Could not send your message. Please try again.")}finally{setBusy(false)}};
return(<SiteChrome><PageHero kicker="Help — Contact" title="Talk to" accent="us" sub="Order help, exchanges, sizing — send a message and the Fabriklo team will get back to you."/>
<section className="pg-section"><div className="wrap info-grid">
<div className="pg-panel">{done?<div className="info-success"><div className="pg-success-badge">✓</div><h2 className="display">Message sent</h2><p>Thanks, {form.name.split(" ")[0]}. We will reply to {form.phone} soon.</p><button className="pg-ghost" onClick={()=>{setDone(false);setForm({name:"",email:"",phone:"",topic:"Order help",msg:""})}}>Send another</button></div>:
<form className="pg-form" onSubmit={submit} noValidate><div className="pg-fields-2"><label className="pg-field">Your name<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Full name"/></label><label className="pg-field">Mobile number<input value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="01XXXXXXXXX" inputMode="tel"/></label></div>
<label className="pg-field">Email (optional)<input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="you@example.com" autoComplete="email"/></label>
<label className="pg-field">Topic<select value={form.topic} onChange={e=>setForm({...form,topic:e.target.value})}><option>Order help</option><option>Exchange / return</option><option>Size advice</option><option>Payment</option><option>Something else</option></select></label>
<label className="pg-field">Message<textarea rows={5} value={form.msg} onChange={e=>setForm({...form,msg:e.target.value})} placeholder="Your order code helps us reply faster…"/></label>
{err&&<p className="pg-msg" role="alert">{err}</p>}<button className="pg-cta" type="submit" disabled={busy} aria-busy={busy}>{busy?"Sending…":"Send message"}</button></form>}</div>
<div className="info-stack"><article className="info-card"><h3>Studio</h3><p>Uttara, Dhaka, Bangladesh<br/>A GTATION in-house clothing label.</p></article><article className="info-card"><h3>Order help</h3><p>Have your order code ready — track it anytime on the <Link href="/track-order">track-order page</Link>.</p></article><article className="info-card"><h3>Exchange</h3><p>7-day size/colour exchange. Read the <Link href="/returns">returns page</Link> first, then message us.</p></article></div>
</div></section></SiteChrome>)}

export function About(){return(<SiteChrome><PageHero kicker="Our Story" title="It's" accent="you." sub="Five pieces of cloth, held together by a single dashed stitch. Different colours, different people, one thread through all of it."/>
<section className="pg-section"><div className="wrap">
<div className="info-about"><img src="/images/fabriklo-asset-091867.png" alt="Fabriklo stitched F mark"/><div><h2 className="display">Not for everyone.<br/><em>Always for you.</em></h2><p>Fabriklo is the in-house clothing label of GTATION, designed in Uttara, Dhaka. We build bold blocks of colour — navy, red, green, magenta, mint — and finish every piece with our signature dashed stitch on seams, pockets and hems.</p><p>No noise, no filler. Pieces you mix your way, because the outfit is finished by the person wearing it.</p></div></div>
<div className="info-cards">{[["Cut","Every piece starts as a bold block of colour."],["Stitch","The dashed stitch is our signature, across the whole drop."],["Wear","Then it becomes yours — styled your way, every day."]].map((c,i)=><article className="info-card big" key={c[0]}><span className="info-num">0{i+1}</span><h3>{c[0]}</h3><p>{c[1]}</p></article>)}</div>
<div className="pg-cta-row"><Link className="pg-cta" href="/shop">Shop the drop</Link><Link className="pg-ghost" href="/#fit">Try the Fit Room</Link></div>
</div></section></SiteChrome>)}
