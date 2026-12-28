"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { formatTaka, variantPrice, type Product, type ProductVariant, type Size } from "@/lib/catalog";
import { readCachedVariants, toggleWishlist } from "@/lib/store";
import { fetchStockDetail } from "@/lib/stock";
import { animateAddToBag } from "@/lib/fly-to-bag";
import VariantPicker, { defaultVariantSelection, findVariant } from "./VariantPicker";

export default function ProductCard({ product, wished, onWishChange, variants: variantsProp, initialSize }: {
  product: Product; wished: boolean; onWishChange: (ids: string[]) => void;
  variants?: ProductVariant[]; initialSize?: Size;
}) {
  const router = useRouter();
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>(variantsProp ?? []);
  const [colour, setColour] = useState(product.colourName);
  const [size, setSize] = useState<Size>(initialSize ?? "M");
  const [added, setAdded] = useState(false);
  const touched = useRef(false);

  useEffect(() => { if (variantsProp) setVariants(variantsProp); }, [variantsProp]);
  useEffect(() => {
    if (variantsProp) return;
    const cached = readCachedVariants()[product.id];
    if (cached?.length) { setVariants(cached); return; }
    let live = true;
    fetchStockDetail([product.id]).then((d) => {
      if (live && d?.variants[product.id]?.length) setVariants(d.variants[product.id]);
    });
    return () => { live = false; };
  }, [product.id, variantsProp]);

  useEffect(() => {
    if (!variants.length || touched.current) return;
    const d = defaultVariantSelection(variants, product.colourName);
    setColour(d.colour);
    if (!initialSize) setSize(d.size);
  }, [variants, product.colourName, initialSize]);

  const variant = useMemo(() => findVariant(variants, colour, size), [variants, colour, size]);
  const price = variantPrice(variant, product.price);
  const soldOut = variants.length > 0 && (!variant || variant.stock === 0);
  const low = variant && variant.stock > 0 && variant.stock <= 5 ? variant.stock : null;

  const animateAdd = (e: React.MouseEvent<HTMLButtonElement>, toast: boolean) =>
    animateAddToBag(
      [{
        id: product.id, size, qty: 1, sourceEl: imgRef.current, imgSrc: product.img,
        addOptions: {
          variantId: variant?.id, colour: variants.length ? colour : product.colourName, price,
        },
      }],
      {
        button: e.currentTarget,
        labelEl: e.currentTarget.querySelector("span"),
        addingLabel: "Adding…",
        doneLabel: "In Bag ✓",
        ...(toast ? { toastLabel: `${product.name} · ${colour} · ${size}` } : {}),
      }
    );
  const handleAdd = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (soldOut) return;
    setAdded(true);
    await animateAdd(e, true);
    window.setTimeout(() => setAdded(false), 1800);
  };
  const handleBuy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (soldOut) return;
    // Brief bag animation first, then checkout (item lands before we leave).
    if (await animateAdd(e, false)) router.push("/checkout");
  };

  return (
    <article className="pg-card simple-card">
      <div className="pg-card-media">
        <Link href={`/products/${product.id}`} aria-label={product.name} className="pg-card-imglink">
          <Image ref={imgRef} src={product.img} alt={product.name} width={640} height={640}
            sizes="(max-width: 640px) 50vw, (max-width: 1100px) 33vw, 320px" loading="lazy"
            style={{ objectFit: "contain", objectPosition: "center" }} />
        </Link>
        <button type="button" className={`pg-heart${wished ? " on" : ""}`}
          aria-label={wished ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          aria-pressed={wished} onClick={() => onWishChange(toggleWishlist(product.id))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5S4 15.5 4 9.8A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.8c0 5.7-8 10.7-8 10.7Z" /></svg>
        </button>
        <span className="pg-colour-dot" style={{ background: variant?.colourHex ?? product.colourHex }} title={colour} aria-hidden="true" />
        <div className="card-actions">
          <button type="button" className={`btn-add-bag${added ? " added" : ""}`} onClick={handleAdd} disabled={soldOut}>
            <span>{soldOut ? "Sold Out" : added ? "In Bag ✓" : "Add to Bag"}</span>
          </button>
          <button type="button" className="btn-buy-now" onClick={handleBuy} disabled={soldOut}><span>Buy Now</span></button>
        </div>
      </div>
      <div className="pg-card-body">
        <Link href={`/products/${product.id}`} className="pg-card-name">{product.name}</Link>
        <div className="pg-card-cat-text">{product.cat} · {colour}</div>
        <div className="pg-price">{formatTaka(price)}
          {low ? <small className="vp-stock low"> · Only {low} left</small> : null}
        </div>
        <VariantPicker compact variants={variants} colour={colour} size={size}
          onColour={(c) => { touched.current = true; setColour(c); }}
          onSize={(s) => { touched.current = true; setSize(s); }} />
      </div>
    </article>
  );
}
