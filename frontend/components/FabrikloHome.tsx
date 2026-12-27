"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  PRODUCTS,
  SIZES,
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

interface ToastState {
  message: string;
  boldPrefix?: string;
  open: boolean;
}

const BAND_WORDS = [
  "Not for everyone",
  "Always for you",
  "It's you",
  "Stitched in colour",
];
const BAND_SEQUENCE = [...BAND_WORDS, ...BAND_WORDS, ...BAND_WORDS, ...BAND_WORDS];

export default function FabrikloHome() {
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

  // Hydrate persisted cart from localStorage after mount (SSR-safe)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("fabriklo_bag_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const validIds = new Set(PRODUCTS.map((p) => p.id));
          const validSizes = new Set<string>(SIZES);
          const safeItems: BagItem[] = parsed.filter(
            (it): it is BagItem =>
              Boolean(it) &&
              typeof it.id === "string" &&
              validIds.has(it.id) &&
              typeof it.size === "string" &&
              validSizes.has(it.size) &&
              typeof it.qty === "number" &&
              it.qty >= 1 &&
              it.qty <= 99
          );
          if (safeItems.length) setBag(safeItems);
        }
      }
    } catch {
      // Ignore storage errors (e.g. private mode / quota)
    } finally {
      bagHydratedRef.current = true;
    }
  }, []);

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
    setBag((prev) => {
      const idx = prev.findIndex((item) => item.id === id && item.size === size);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, qty: Math.min(99, item.qty + qty) } : item
        );
      }
      return [...prev, { id, size, qty }];
    });
  }, []);

  const changeBagQty = useCallback((id: string, size: Size, delta: number) => {
    setBag((prev) =>
      prev
        .map((item) =>
          item.id === id && item.size === size
            ? { ...item, qty: item.qty + delta }
            : item
        )
        .filter((item) => item.qty > 0)
    );
  }, []);

  const removeBagItem = useCallback(
    (id: string, size: Size) => {
      setBag((prev) =>
        prev.filter((item) => !(item.id === id && item.size === size))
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
            <a href="#fit">Fit Room</a>
            <a href="#rail">The Rail</a>
            <a href="#look">Shop the Look</a>
            <a href="#categories">Categories</a>
            <a href="#shop">Shop</a>
            <a href="#story">Our Story</a>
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
            <button
              className="icon-btn"
              id="accountBtn"
              aria-label="Account"
              onClick={() =>
                showToast("Accounts arrive with the live store — this is the demo")
              }
            >
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c1.6-3.6 4.6-5.4 8-5.4s6.4 1.8 8 5.4" />
              </svg>
            </button>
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
          ["#fit", "Fit Room"],
          ["#rail", "The Rail"],
          ["#look", "Shop the Look"],
          ["#categories", "Categories"],
          ["#shop", "Shop"],
          ["#story", "Our Story"],
        ].map(([href, label]) => (
          <a key={href} href={href} onClick={() => setMenuOpen(false)}>
            {label} <span>→</span>
          </a>
        ))}
      </div>

      <main id="top">
        <HeroOrbit onAddWithBagDrop={handleAddWithBagDrop} />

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

        <UnzipStoreSection
          onAddWithBagDrop={handleAddWithBagDrop}
          onToast={showToast}
        />



        <StitchDivider d="M0,30 C200,-10 400,70 600,30 C800,-10 1000,70 1200,30" />

        <ShopTheLook
          resetSignal={restockSignal}
          onToast={showToast}
          onAddBatchWithBagDrop={handleAddBatchWithBagDrop}
        />

        {/* <StepInside onAddWithBagDrop={handleAddWithBagDrop} /> */}

        <CategoriesSection onSelectCategory={filterAndScroll} />

        <LookbookSection />

        <StitchDivider d="M0,30 C200,70 400,-10 600,30 C800,70 1000,-10 1200,30" />

        <ProductGrid
          activeFilter={activeFilter}
          onFilterChange={setActiveFilter}
          onQuickAddWithBagDrop={handleAddWithBagDrop}
        />

        <StorySection />

        <NewsletterSection onToast={showToast} />
      </main>

      <Footer onFilterShop={filterAndScroll} onToast={showToast} />

      <BagDrawer
        open={bagOpen}
        items={bag}
        onClose={() => setBagOpen(false)}
        onChangeQty={changeBagQty}
        onRemove={removeBagItem}
        onCheckout={() =>
          showToast(
            bag.length
              ? "Demo checkout — connect a store to go live"
              : "Your bag is empty — add a piece first"
          )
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
