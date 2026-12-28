"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { bagCount, readWishlist } from "@/lib/store";
import { Footer } from "@/components/StoryNewsletterFooter";
import SearchOverlay from "./SearchOverlay";
import { useRouter } from "next/navigation";

const NAV: Array<[string, string]> = [
  ["/shop", "Shop"],
  ["/categories", "Categories"],
  ["/fit-room", "Fit Room"],
  ["/lookbook", "Lookbook"],
  ["/about", "About"],
];

export function SiteHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const [searchOpen, setSearchOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [heldCount, setHeldCount] = useState<number | null>(null);
  const [wish, setWish] = useState(0);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const sync = () => { setCount(bagCount()); setWish(readWishlist().length); };
    sync();
    window.addEventListener("fabriklo-store", sync);
    window.addEventListener("storage", sync);
    // Paper-bag animation freezes the badge while it counts landings.
    const onHold = (e: Event) =>
      setHeldCount((e as CustomEvent<number | null>).detail ?? null);
    window.addEventListener("fabriklo-bag-hold", onHold);
    return () => {
      window.removeEventListener("fabriklo-store", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener("fabriklo-bag-hold", onHold);
    };
  }, [pathname]);

  return (
    <>
      <div className="pg-header">
        <div className="wrap pg-bar">
          <Link className="pg-brand" href="/" aria-label="Fabriklo home">
            <img src="/brand/fabriklo-navbar-logo.png" alt="Fabriklo — It's you" />
          </Link>
          <nav className="pg-nav" aria-label="Main">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href} className={pathname === href ? "on" : undefined}>{label}</Link>
            ))}
          </nav>
          <div className="pg-actions">
            <button type="button" className="pg-icon" aria-label="Search products" onClick={() => setSearchOpen(true)}>
              <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg>
            </button>
            <Link className="pg-icon" href="/wishlist" aria-label="Wishlist">
              <svg viewBox="0 0 24 24"><path d="M12 20.5S4 15.5 4 9.8A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.8c0 5.7-8 10.7-8 10.7Z" /></svg>
              {wish > 0 && <span className="pg-count">{wish}</span>}
            </Link>
            <Link className="pg-icon" href="/dashboard" aria-label="My account">
              <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.6-3.6 4.6-5.4 8-5.4s6.4 1.8 8 5.4" /></svg>
            </Link>
            <Link className="pg-icon" id="bagBtn" href="/cart" aria-label="Open bag">
              <svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 12.2a1.8 1.8 0 0 1-1.8 1.8H8A1.8 1.8 0 0 1 6.2 20.2L5 8Z" /><path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10" /></svg>
              {(heldCount ?? count) > 0 && <span className="pg-count">{heldCount ?? count}</span>}
            </Link>
            <button className="pg-icon pg-burger" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu((o) => !o)}>
              <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10" /></svg>
            </button>
          </div>
        </div>
        <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)}
          onSelectProduct={(id) => router.push(`/products/${id}`)} />
        {menu && (
          <nav className="pg-mobile" aria-label="Mobile">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href} onClick={() => setMenu(false)}>{label} <span>→</span></Link>
            ))}
          </nav>
        )}
      </div>
    </>
  );
}

export function SiteFooter() {
  return <Footer />;
}

export default function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <div className="pg-page">
      <SiteHeader />
      <main className="pg-main">{children}</main>
      <SiteFooter />
    </div>
  );
}

export function PageHero({ kicker, title, accent, sub }: { kicker: string; title: string; accent?: string; sub?: string }) {
  return (
    <section className="pg-hero">
      <div className="wrap">
        <span className="label pg-kicker">{kicker}</span>
        <h1 className="display">{title} {accent && <em>{accent}</em>}</h1>
        {sub && <p>{sub}</p>}
        <div className="pg-stitch" aria-hidden="true" />
      </div>
    </section>
  );
}
