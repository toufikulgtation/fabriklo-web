"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  SIZES,
  formatTaka,
  variantPrice,
  type BagItem,
  type Product,
  type ProductVariant,
  type Size,
} from "@/lib/catalog";
import BagDrawer from "./BagDrawer";
import { readBag, readWishlist, toggleWishlist, trackView, writeBag } from "@/lib/store";
import { fetchProductVariants } from "@/lib/stock";
import VariantPicker, { defaultVariantSelection, findVariant } from "./VariantPicker";
import ProductReviews from "./ProductReviews";
import RecentlyViewed from "./RecentlyViewed";
import { useRouter } from "next/navigation";
import { useProducts } from "@/lib/use-storefront";
import { animateAddToBag } from "@/lib/fly-to-bag";

interface ProductDetailsViewProps {
  product: Product;
}

type GalleryMode = "studio" | "male" | "female";

const SIZE_CHART: Record<Size, { chest: string; length: string; shoulder: string }> = {
  S: { chest: '40"', length: '27"', shoulder: '19"' },
  M: { chest: '42"', length: '28"', shoulder: '20"' },
  L: { chest: '44"', length: '29"', shoulder: '21"' },
  XL: { chest: '46"', length: '30"', shoulder: '22"' },
};

export default function ProductDetailsView({ product: initialProduct }: ProductDetailsViewProps) {
  const { products: apiProducts } = useProducts();
  const product = apiProducts.find((p) => p.id === initialProduct.id || p.slug === initialProduct.id) ?? initialProduct;
  const router = useRouter();
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [colour, setColour] = useState(product.colourName);
  const [bag, setBag] = useState<BagItem[]>([]);
  const [bagHydrated, setBagHydrated] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [size, setSize] = useState<Size>("M");
  const [qty, setQty] = useState(1);
  const [galleryMode, setGalleryMode] = useState<GalleryMode>("studio");
  const [zoomed, setZoomed] = useState(false);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [relAdded, setRelAdded] = useState<string | null>(null);
  useEffect(() => {
    setWishlist(readWishlist());
    trackView(product.id);
    let live = true;
    fetchProductVariants(product.id).then((list) => {
      if (!live || !list?.length) return;
      setVariants(list);
      const d = defaultVariantSelection(list, product.colourName);
      setColour(d.colour); setSize(d.size);
    });
    return () => { live = false; };
  }, [product.id, product.colourName]);
  const [toast, setToast] = useState<{ open: boolean; text: string }>({
    open: false,
    text: "",
  });

  const showToast = useCallback((text: string) => {
    setToast({ open: true, text });
    window.setTimeout(() => {
      setToast((prev) => ({ ...prev, open: false }));
    }, 2600);
  }, []);

  useEffect(() => {
    setBag(readBag());
    setBagHydrated(true);
  }, []);

  useEffect(() => {
    if (!bagHydrated) return;
    writeBag(bag);
  }, [bag, bagHydrated]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBagOpen(false);
        setShowSizeGuide(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const totalQty = bag.reduce((sum, item) => sum + item.qty, 0);

  const variant = findVariant(variants, colour, size);
  const unitPrice = variantPrice(variant, product.price);
  const soldOut = variants.length > 0 && (!variant || variant.stock === 0);

  const handleAddToBag = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (soldOut) { showToast(`Sold out in ${colour} · ${size} — pick another size or colour`); return; }
    const cap = variant ? variant.stock : 99;
    const addQty = Math.min(qty, cap);
    if (addQty <= 0) { showToast("That colour/size is out of stock"); return; }
    const stageImg = document.querySelector(".pdp-stage img");
    await animateAddToBag(
      [{ id: product.id, size, qty: addQty, sourceEl: stageImg, imgSrc: product.img }],
      {
        button: e.currentTarget,
        labelEl: e.currentTarget.querySelector("span"),
        addingLabel: "Adding…",
        doneLabel: "✓ Added to Bag",
        commit: () => setBag((prev) => {
      const idx = prev.findIndex((i) => i.id === product.id && i.size === size &&
        (i.variantId ?? "") === (variant?.id ?? "") && (i.colour ?? "") === (variants.length ? colour : ""));
      if (idx >= 0) {
        return prev.map((i, idx2) =>
          idx2 === idx ? { ...i, qty: Math.min(99, cap, i.qty + addQty), price: unitPrice } : i
        );
      }
      return [...prev, {
        id: product.id, size, qty: addQty,
        ...(variant ? { variantId: variant.id } : {}),
        colour: variants.length ? colour : product.colourName,
        price: unitPrice,
      }];
        }),
      }
    );
    setAddedFeedback(true);
    showToast(`${product.name} · ${colour} · Size ${size} × ${addQty} added to bag`);
    window.setTimeout(() => setAddedFeedback(false), 1400);
  };

  const quickAddRelated = async (rel: Product, e: React.MouseEvent<HTMLButtonElement>) => {
    const cardImg = e.currentTarget.closest(".pg-card")?.querySelector("img") ?? null;
    setRelAdded(rel.id);
    await animateAddToBag(
      [{ id: rel.id, size: "M", qty: 1, sourceEl: cardImg, imgSrc: rel.img }],
      {
        button: e.currentTarget,
        labelEl: e.currentTarget.querySelector("span"),
        addingLabel: "Adding…",
        doneLabel: "In Bag ✓",
        commit: () => setBag((prev) => {
          const idx = prev.findIndex((i) => i.id === rel.id && i.size === "M");
          if (idx >= 0) return prev.map((i, j) => j === idx ? { ...i, qty: Math.min(99, i.qty + 1) } : i);
          return [...prev, { id: rel.id, size: "M" as Size, qty: 1, colour: rel.colourName, price: rel.price }];
        }),
      }
    );
    showToast(`${rel.name} · Size M added to bag`);
    window.setTimeout(() => setRelAdded(null), 1600);
  };

  const changeBagQty = (id: string, s: Size, delta: number, variantId?: string) => {
    setBag((prev) =>
      prev
        .map((item) =>
          item.id === id && item.size === s && (item.variantId ?? "") === (variantId ?? "")
            ? { ...item, qty: item.qty + delta }
            : item
        )
        .filter((item) => item.qty > 0)
    );
  };

  const removeBagItem = (id: string, s: Size, variantId?: string) => {
    setBag((prev) => prev.filter((item) => !(item.id === id && item.size === s && (item.variantId ?? "") === (variantId ?? ""))));
    showToast("Removed from bag");
  };

  const relatedProducts = useMemo(() => {
    const sameCat = apiProducts.filter(
      (p) => p.id !== product.id && p.cat === product.cat
    );
    const others = apiProducts.filter(
      (p) => p.id !== product.id && p.cat !== product.cat
    );
    return [...sameCat, ...others].slice(0, 4);
  }, [apiProducts, product.id, product.cat]);

  const activeImgSrc =
    galleryMode === "studio"
      ? product.img
      : `/images/fit/fit-${galleryMode}-${product.id}.jpg`;

  return (
    <div className="pdp-page">
      {/* Top Navbar */}
      <header className="scrolled">
        <div className="wrap bar">
          <Link className="brand" href="/" aria-label="Fabriklo home">
            <img
              src="/brand/fabriklo-navbar-logo.png"
              alt="Fabriklo — It's you"
            />
          </Link>

          <nav className="main" aria-label="Breadcrumb navigation">
            <Link href="/#fit">Fit Room</Link>
            <Link href="/#unzip-store">3D Boutique</Link>
            <Link href="/#rail">The Rail</Link>
            <Link href="/#shop">Shop</Link>
          </nav>

          <div className="bar-actions">
            <Link className="pdp-back-pill" href="/">
              ← Back to Store
            </Link>
            <button
              type="button"
              className="icon-btn"
              id="bagBtn"
              aria-label="Open bag"
              onClick={() => setBagOpen(true)}
            >
              <svg viewBox="0 0 24 24">
                <path d="M5 8h14l-1.2 12.2a1.8 1.8 0 0 1-1.8 1.8H8A1.8 1.8 0 0 1 6.2 20.2L5 8Z" />
                <path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10" />
              </svg>
              <span className={`bag-count${totalQty > 0 ? " on" : ""}`}>
                {totalQty}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="pdp-main wrap">
        {/* Breadcrumb */}
        <div className="pdp-crumb">
          <Link href="/">Store</Link>
          <span>/</span>
          <Link href="/#shop">{product.cat}</Link>
          <span>/</span>
          <strong>{product.name}</strong>
        </div>

        {/* 2-Column Product Showcase */}
        <section className="pdp-grid" aria-label={product.name}>
          {/* Left: Gallery */}
          <div className="pdp-gallery">
            <div
              className={`pdp-stage${zoomed ? " is-zoomed" : ""}${
                galleryMode !== "studio" ? " is-model" : ""
              }`}
              onClick={() => setZoomed((z) => !z)}
              role="button"
              tabIndex={0}
              aria-label={zoomed ? "Zoom out product image" : "Zoom in product image"}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setZoomed((z) => !z);
                }
              }}
            >
              <span className="pdp-badge">{product.cat}</span>
              <img
                src={activeImgSrc}
                alt={`${product.name} — ${galleryMode} view`}
                draggable={false}
              />
              <span className="pdp-zoom-hint">
                {zoomed ? "Click to reset" : "Click to zoom"}
              </span>
            </div>

            {/* Studio / Model View Switcher */}
            <div className="pdp-thumbs" role="group" aria-label="Product view modes">
              {(
                [
                  { id: "studio", label: "Studio Piece", src: product.img },
                  {
                    id: "male",
                    label: "Model · Male",
                    src: `/images/fit/fit-male-${product.id}.jpg`,
                  },
                  {
                    id: "female",
                    label: "Model · Female",
                    src: `/images/fit/fit-female-${product.id}.jpg`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`pdp-thumb${galleryMode === tab.id ? " on" : ""}`}
                  onClick={() => {
                    setGalleryMode(tab.id);
                    setZoomed(false);
                  }}
                >
                  <img src={tab.src} alt="" draggable={false} />
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Right: Info & Purchase Controls */}
          <div className="pdp-info">
            <div className="pdp-colour-row">
              <span
                className="pdp-swatch"
                style={{ background: variant?.colourHex ?? product.colourHex }}
                aria-hidden="true"
              />
              <span className="label">{colour}</span>
            </div>

            <h1 className="display pdp-title">{product.name}</h1>
            <p className="pdp-desc">{product.desc}</p>

            <div className="pdp-price-row">
              <strong className="pdp-price">{formatTaka(unitPrice)}</strong>
              <span className="pdp-demo-tag">Drop 01</span>
            </div>

            {/* Size Selector */}
            <div className="pdp-field">
              <div className="pdp-field-head">
                <span className="label">Select Size</span>
                <button
                  type="button"
                  className="pdp-guide-btn"
                  onClick={() => setShowSizeGuide((s) => !s)}
                >
                  {showSizeGuide ? "Hide Size Guide" : "Size Guide"}
                </button>
              </div>
              <VariantPicker variants={variants} colour={colour} size={size}
                fallbackColour={product.colourName} fallbackHex={product.colourHex}
                onColour={setColour} onSize={setSize} />

              {showSizeGuide && (
                <div className="pdp-size-table">
                  <div className="pdp-size-row head">
                    <span>Size</span>
                    <span>Chest</span>
                    <span>Length</span>
                    <span>Shoulder</span>
                  </div>
                  {SIZES.map((s) => (
                    <div
                      key={s}
                      className={`pdp-size-row${size === s ? " active" : ""}`}
                    >
                      <strong>{s}</strong>
                      <span>{SIZE_CHART[s].chest}</span>
                      <span>{SIZE_CHART[s].length}</span>
                      <span>{SIZE_CHART[s].shoulder}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quantity + Add to Bag */}
            <div className="pdp-actions">
              <div className="pdp-qty" aria-label="Quantity">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                >
                  −
                </button>
                <span>{qty}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQty((q) => Math.min(10, variant?.stock ?? 10, q + 1))}
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className={`cta pdp-add-btn${addedFeedback ? " is-done" : ""}`}
                onClick={(e) => void handleAddToBag(e)}
                disabled={soldOut}
              >
                <span>
                  {soldOut ? "Sold Out" : addedFeedback
                    ? "✓ Added to Bag"
                    : `Add to Bag · ${formatTaka(unitPrice * qty)}`}
                </span>
              </button>
            </div>

            <button
              type="button"
              className="pdp-open-bag"
              onClick={() => setBagOpen(true)}
            >
              View Bag ({totalQty}) →
            </button>

            {/* Craft & Care Details */}
            <div className="pdp-details">
              <div className="pdp-detail-item">
                <strong>01 · Cut &amp; Fabric</strong>
                <p>
                  {product.desc}. Engineered for a relaxed everyday silhouette
                  with clean drape.
                </p>
              </div>
              <div className="pdp-detail-item">
                <strong>02 · Signature Stitch</strong>
                <p>
                  Finished with Fabriklo&apos;s contrast dashed topstitching at
                  seams, pockets, and hem.
                </p>
              </div>
              <div className="pdp-detail-item">
                <strong>03 · Delivery &amp; Returns</strong>
                <p>
                  24–48h Dhaka delivery · 3–5 days nationwide · 7-day easy size
                  exchange.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Related Pieces */}
        <section className="pdp-related" aria-label="More from Drop 01">
          <div className="pdp-related-head">
            <div>
              <span className="label">Complete the rotation</span>
              <h2 className="display">
                More from <em>the drop</em>
              </h2>
            </div>
            <Link className="pdp-back-pill" href="/#shop">
              View All →
            </Link>
          </div>

          <div className="pdp-related-grid">
            {relatedProducts.map((rel) => (
              <article key={rel.id} className="pg-card simple-card">
                <div className="pg-card-media">
                  <Link href={`/products/${rel.id}`} aria-label={rel.name} className="pg-card-imglink">
                    <img src={rel.img} alt={rel.name} loading="lazy" draggable={false} />
                  </Link>
                  <button type="button" className={`pg-heart${wishlist.includes(rel.id) ? " on" : ""}`}
                    aria-label={wishlist.includes(rel.id) ? `Remove ${rel.name} from wishlist` : `Add ${rel.name} to wishlist`}
                    aria-pressed={wishlist.includes(rel.id)}
                    onClick={() => setWishlist(toggleWishlist(rel.id))}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5S4 15.5 4 9.8A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.8c0 5.7-8 10.7-8 10.7Z" /></svg>
                  </button>
                  <span className="pg-colour-dot" style={{ background: rel.colourHex }} title={rel.colourName} aria-hidden="true" />
                  <button type="button" className={`pg-quick-add${relAdded === rel.id ? " added" : ""}`} onClick={(e) => void quickAddRelated(rel, e)}>
                    <span>{relAdded === rel.id ? "In Bag \u2713" : "Quick Add +"}</span>
                  </button>
                </div>
                <div className="pg-card-body">
                  <Link href={`/products/${rel.id}`} className="pg-card-name">{rel.name}</Link>
                  <div className="pg-card-cat-text">{rel.cat}</div>
                  <div className="pg-price">{formatTaka(rel.price)}</div>
                </div>
              </article>
            ))}
          </div>
        </section>
        <ProductReviews productId={product.id} productName={product.name} />
        <RecentlyViewed excludeId={product.id} />
      </main>

      <BagDrawer
        open={bagOpen}
        items={bag}
        onClose={() => setBagOpen(false)}
        onChangeQty={changeBagQty}
        onRemove={removeBagItem}
        onCheckout={() => {
          if (bag.length) router.push("/cart");
          else showToast("Your bag is empty — add a piece first");
        }}
      />

      <div id="toast" className={toast.open ? "on" : undefined} role="status">
        {toast.text}
      </div>
    </div>
  );
}
