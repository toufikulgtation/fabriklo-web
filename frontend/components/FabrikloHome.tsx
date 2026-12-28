"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type BagItem,
  type CategoryFilter,
  type Size,
} from "@/lib/catalog";
import { prefersReducedMotion, runBagDrop } from "@/lib/bag-choreography";
import CustomCursor from "./CustomCursor";
import Preloader from "./Preloader";
import HeroOrbit from "./HeroOrbit";
import FitRoom from "./FitRoom";
import UnzipStoreSection from "./UnzipStoreSection";
import RailSection from "./RailSection";
import ShopTheLook from "./ShopTheLook";
import StepInside from "./StepInside";
import { CategoriesSection, LookbookSection } from "./CategoriesAndLookbook";
import ProductGrid from "./ProductGrid";
import StitchDivider from "./StitchDivider";
import {
  Footer,
  NewsletterSection,
  StorySection,
} from "./StoryNewsletterFooter";
import BagDrawer from "./BagDrawer";
import SearchOverlay from "./SearchOverlay";
import PaperBagOverlay from "./PaperBagOverlay";
import { readBag, readCachedVariants, readPendingVariant } from "@/lib/store";
import { fetchStockDetail } from "@/lib/stock";
import { FEATURES } from "@/lib/feature-flags";
import { useHomepageContent } from "@/lib/content";
import { byId, variantPrice } from "@/lib/catalog";
import { useProducts } from "@/lib/use-storefront";

interface ToastState {
  message: string;
  boldPrefix?: string;
  open: boolean;
}


export default function FabrikloHome() {
  // /api/content (heroSlides + content) with hardcoded fallback defaults.
  const { heroSlides, content } = useHomepageContent();
  const { products: apiProducts } = useProducts();
  const bandHalf = [...content.marqueeItems, ...content.marqueeItems];
  const bandSequence = [...bandHalf, ...bandHalf];
  const [bag, setBag] = useState<BagItem[]>([]);
  const [heldBagCount, setHeldBagCount] = useState<number | null>(null);
  const [takenRail, setTakenRail] = useState<Set<string>>(() => new Set());
  const [restockSignal, setRestockSignal] = useState(0);
  const [closeViewerSignal, setCloseViewerSignal] = useState(0);
  const [activeFilter, setActiveFilter] = useState<CategoryFilter>("All");
  const [bagOpen, setBagOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [toast, setToast] = useState<ToastState>({
    message: "",
    open: false,
  });

  const toastTimerRef = useRef<number | null>(null);
  const bagHydratedRef = useRef(false);
  const bagCountRef = useRef(0);
  const navBagCountRef = useRef<HTMLSpanElement | null>(null);
  bagCountRef.current = bag.reduce((sum, item) => sum + item.qty, 0);

  // Hydrate persisted cart from localStorage after mount (SSR-safe).
  // readBag preserves variantId/colour/price snapshot.
  useEffect(() => {
    const items = readBag();
    if (items.length) setBag(items);
    bagHydratedRef.current = true;
  }, []);
  // Cache backend variants so homepage adds carry variantId + price.
  useEffect(() => {
    if (apiProducts.length) fetchStockDetail(apiProducts.map((p) => p.id)).catch(() => {});
  }, [apiProducts]);

  // Persist cart to localStorage on changes
  useEffect(() => {
    if (!bagHydratedRef.current) return;
    try {
      window.localStorage.setItem("fabriklo_bag_v1", JSON.stringify(bag));
    } catch {
      // Ignore storage errors
    }
  }, [bag]);

  const showToast = useCallback((message: string, boldPrefix?: string) => {
    setToast({ message, boldPrefix, open: true });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, open: false }));
    }, 2800);
  }, []);

  // Merged quantity bag update (no duplicate line items!)
  const commitBagItem = useCallback((id: string, size: Size, qty: number) => {
    const cached = readCachedVariants()[id] ?? [];
    const pending = readPendingVariant(id);
    const variant = cached.find((v) => v.id === pending && v.size === size) ?? cached.find((v) => v.size === size);
    const colour = variant?.colour;
    const price = variantPrice(variant, byId(id).price);
    setBag((prev) => {
      const idx = prev.findIndex((item) => item.id === id && item.size === size &&
        (item.variantId ?? "") === (variant?.id ?? ""));
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, qty: Math.min(99, item.qty + qty), price } : item
        );
      }
      return [...prev, {
        id, size, qty, price,
        ...(variant ? { variantId: variant.id } : {}),
        ...(colour ? { colour } : { colour: byId(id).colourName }),
      }];
    });
  }, []);

  const changeBagQty = useCallback((id: string, size: Size, delta: number, variantId?: string) => {
    setBag((prev) =>
      prev
        .map((item) =>
          item.id === id && item.size === size && (item.variantId ?? "") === (variantId ?? "")
            ? { ...item, qty: item.qty + delta }
            : item
        )
        .filter((item) => item.qty > 0)
    );
  }, []);

  const removeBagItem = useCallback(
    (id: string, size: Size, variantId?: string) => {
      setBag((prev) =>
        prev.filter((item) => !(item.id === id && item.size === size && (item.variantId ?? "") === (variantId ?? "")))
      );
      showToast("Removed from bag");
    },
    [showToast]
  );

  const handleAddWithBagDrop = useCallback(
    async (opts: {
      id: string;
      size: Size;
      qty?: number;
      sourceEl: Element | null;
      onDetach?: () => void;
      button: HTMLElement | null;
      labelEl: HTMLElement | null;
      addingLabel?: string;
      doneLabel?: string;
    }) => {
      return runBagDrop({
        entries: [
          {
            id: opts.id,
            size: opts.size,
            qty: opts.qty ?? 1,
            sourceEl: opts.sourceEl,
            onDetach: opts.onDetach,
          },
        ],
        button: opts.button,
        labelEl: opts.labelEl,
        addingLabel: opts.addingLabel,
        doneLabel: opts.doneLabel,
        initialCount: bagCountRef.current,
        onCommit: commitBagItem,
        onHoldCount: setHeldBagCount,
      });
    },
    [commitBagItem]
  );

  const handleAddBatchWithBagDrop = useCallback(
    async (opts: {
      entries: Array<{
        id: string;
        size: Size;
        qty?: number;
        sourceEl: Element | null;
        onDetach?: () => void;
      }>;
      button: HTMLElement | null;
      labelEl: HTMLElement | null;
      addingLabel?: string;
      doneLabel?: string;
    }) => {
      return runBagDrop({
        entries: opts.entries,
        button: opts.button,
        labelEl: opts.labelEl,
        addingLabel: opts.addingLabel,
        doneLabel: opts.doneLabel,
        initialCount: bagCountRef.current,
        onCommit: commitBagItem,
        onHoldCount: setHeldBagCount,
      });
    },
    [commitBagItem]
  );

  const handleMarkRailTaken = useCallback((id: string) => {
    setTakenRail((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const handleRestock = useCallback(() => {
    setTakenRail(new Set());
    setRestockSignal((s) => s + 1);
  }, []);

  const filterAndScroll = useCallback((filter: CategoryFilter) => {
    setActiveFilter(filter);
    document.getElementById("shop")?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);

  const handleSelectSearchProduct = useCallback((id: string) => {
    setSearchOpen(false);
    setActiveFilter("All");
    window.setTimeout(() => {
      const el = document.getElementById(`prod-${id}`);
      if (!el) return;
      el.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "center",
      });
      el.animate([{ transform: "scale(1.04)" }, { transform: "scale(1)" }], {
        duration: 560,
        easing: "ease-out",
      });
    }, 60);
  }, []);

  // Scroll header state, Escape handler, and reveal IntersectionObserver
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setBagOpen(false);
        setMenuOpen(false);
        setCloseViewerSignal((n) => n + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    // Prevent native ghost-dragging of product/look images in all browsers (incl. Firefox)
    const onDragStart = (e: DragEvent) => {
      if (e.target instanceof HTMLImageElement) e.preventDefault();
    };
    document.addEventListener("dragstart", onDragStart);

    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            en.target.classList.add("in");
            io.unobserve(en.target);
          }
        }
      },
      { threshold: 0.14 }
    );
    document.querySelectorAll("[data-reveal]").forEach((el) => io.observe(el));

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("dragstart", onDragStart);
      io.disconnect();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const totalQty = bag.reduce((sum, item) => sum + item.qty, 0);
  const shownCount = heldBagCount === null ? totalQty : heldBagCount;

  return (
    <>
      <CustomCursor />
      <Preloader />

      <header id="siteHeader" className={scrolled ? "scrolled" : undefined}>
        <div className="wrap bar">
          <a className="brand" href="#top" aria-label="Fabriklo home">
            <img
              src="/brand/fabriklo-navbar-logo.png"
              alt="Fabriklo — It's you"
            />
          </a>
          <nav className="main" aria-label="Main">
            <a href="/shop">Shop</a>
            <a href="/categories">Categories</a>
            <a href="/fit-room">Fit Room</a>
            <a href="/lookbook">Lookbook</a>
            <a href="/about">About</a>
          </nav>
          <div className="bar-actions">
            <button
              className="icon-btn"
              id="searchBtn"
              aria-label="Search products"
              onClick={() => setSearchOpen(true)}
            >
              <svg viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.8-3.8" />
              </svg>
            </button>
            <a
              className="icon-btn"
              aria-label="Wishlist"
              href="/wishlist"
            >
              <svg viewBox="0 0 24 24">
                <path d="M12 20.5S4 15.5 4 9.8A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.8c0 5.7-8 10.7-8 10.7Z" />
              </svg>
            </a>
            <a
              className="icon-btn"
              id="accountBtn"
              aria-label="Account"
              href="/account"
            >
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c1.6-3.6 4.6-5.4 8-5.4s6.4 1.8 8 5.4" />
              </svg>
            </a>
            <button
              className="icon-btn"
              id="bagBtn"
              aria-label="Open bag"
              onClick={() => setBagOpen(true)}
            >
              <svg viewBox="0 0 24 24">
                <path d="M5 8h14l-1.2 12.2a1.8 1.8 0 0 1-1.8 1.8H8A1.8 1.8 0 0 1 6.2 20.2L5 8Z" />
                <path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10" />
              </svg>
              <span
                className={`bag-count${shownCount > 0 ? " on" : ""}`}
                id="bagCount"
                ref={navBagCountRef}
              >
                {shownCount}
              </span>
            </button>
            <button
              className="icon-btn"
              id="burger"
              aria-label="Open menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <svg viewBox="0 0 24 24">
                <path d="M4 7h16M4 12h16M4 17h10" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <div
        className={`mobile-menu${menuOpen ? " open" : ""}`}
        id="mobileMenu"
      >
        {[
          ["/shop", "Shop"],
          ["/categories", "Categories"],
          ["/fit-room", "Fit Room"],
          ["/lookbook", "Lookbook"],
          ["/about", "About"],
        ].map(([href, label]) => (
          <a key={href} href={href} onClick={() => setMenuOpen(false)}>
            {label} <span>→</span>
          </a>
        ))}
      </div>

      <main id="top">
        <HeroOrbit
          slides={heroSlides}
          content={content}
          onAddWithBagDrop={handleAddWithBagDrop}
        />

        <div className="band-wrap" aria-hidden="true">
          <div className="band">
            <div className="band-track">
              {bandSequence.map((word, i) => (
                <span key={`${word}-${i}`}>{word}</span>
              ))}
            </div>
          </div>
        </div>

        <RailSection
          takenRail={takenRail}
          onMarkTaken={handleMarkRailTaken}
          onRestock={handleRestock}
          onToast={showToast}
          onAddWithBagDrop={handleAddWithBagDrop}
          closeSignal={closeViewerSignal}
        />

        <FitRoom
          bagCount={shownCount}
          onOpenBag={() => setBagOpen(true)}
          onToast={showToast}
          onAddBatchWithBagDrop={handleAddBatchWithBagDrop}
        />

        <section className="fr-home-cta">
          <div className="wrap">
            <div>
              <h2>Want the full Fit Room?</h2>
              <p>Style a complete outfit on its own page — model, pieces, full-fit price.</p>
            </div>
            <a href="/fit-room">Open Fit Room →</a>
          </div>
        </section>

        {FEATURES.threeDOutlet && (
          <UnzipStoreSection
            onAddWithBagDrop={handleAddWithBagDrop}
            onToast={showToast}
          />
        )}



        <StitchDivider d="M0,30 C200,-10 400,70 600,30 C800,-10 1000,70 1200,30" />

        {FEATURES.shopTheLook && (
          <ShopTheLook
            resetSignal={restockSignal}
            onToast={showToast}
            onAddBatchWithBagDrop={handleAddBatchWithBagDrop}
          />
        )}

        {FEATURES.threeDOutlet && (
          <StepInside onAddWithBagDrop={handleAddWithBagDrop} />
        )}

        <CategoriesSection onSelectCategory={filterAndScroll} content={content.categories} />

        <LookbookSection content={content.lookbook} />

        <StitchDivider d="M0,30 C200,70 400,-10 600,30 C800,70 1000,-10 1200,30" />

        <ProductGrid
          activeFilter={activeFilter}
          onFilterChange={setActiveFilter}
          onQuickAddWithBagDrop={handleAddWithBagDrop}
        />

        <StorySection content={content.story} />

        <NewsletterSection onToast={showToast} content={content.newsletter} />
      </main>

      <Footer onFilterShop={filterAndScroll} onToast={showToast} content={content.footer} />

      <BagDrawer
        open={bagOpen}
        items={bag}
        onClose={() => setBagOpen(false)}
        onChangeQty={changeBagQty}
        onRemove={removeBagItem}
        onCheckout={() =>
          showToast("Your bag is empty — add a piece first")
        }
      />

      <SearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectProduct={handleSelectSearchProduct}
      />

      <PaperBagOverlay />

      <div id="toast" className={toast.open ? "on" : undefined} role="status">
        {toast.boldPrefix && (
          <>
            <b>{toast.boldPrefix}</b>&nbsp;
          </>
        )}
        {toast.message}
      </div>
    </>
  );
}
