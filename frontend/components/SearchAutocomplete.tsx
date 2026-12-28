"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { formatTaka } from "@/lib/catalog";
import { fetchSuggestions, localSuggestions, type Suggestions } from "@/lib/storefront";

interface FlatItem { key: string; label: string; sub: string; href: string; img?: string; group: string; productId?: string; }

/** Search input with debounced autocomplete (products / categories / blog),
 *  keyboard navigation, and local-catalog fallback when backend is off. */
export default function SearchAutocomplete({
  value, onChange, placeholder = "Search tees, hoodies, colours…",
  autoFocus = false, onNavigate, inputClassName, onPickProduct,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onNavigate?: () => void;
  inputClassName?: string;
  /** When set, product suggestions call this instead of navigating. */
  onPickProduct?: (id: string) => void;
}) {
  const router = useRouter();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [sugg, setSugg] = useState<Suggestions>({ products: [], categories: [], blog: [] });
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) { setSugg({ products: [], categories: [], blog: [] }); setActive(-1); return; }
    setSugg(localSuggestions(q)); // instant local paint, API refines
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      fetchSuggestions(q, ctrl.signal)
        .then((s) => { setSugg(s); setActive(-1); })
        .catch(() => { /* aborted */ });
    }, 250);
    return () => { window.clearTimeout(t); ctrl.abort(); };
  }, [value]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const items: FlatItem[] = useMemo(() => [
    ...sugg.products.map((p) => ({
      key: `p-${p.id}`, group: "Products", label: p.name,
      sub: `${formatTaka(p.price)} · ${p.cat}${p.stock === 0 ? " · Sold out" : ""}`,
      href: `/products/${p.id}`, img: p.img, productId: p.id,
    })),
    ...sugg.categories.map((c) => ({
      key: `c-${c.id}`, group: "Categories", label: c.name, sub: "Browse category",
      href: `/shop?cat=${encodeURIComponent(c.name)}`,
    })),
    ...sugg.blog.map((b) => ({
      key: `b-${b.slug}`, group: "Journal", label: b.title,
      sub: b.category ?? "Story", href: `/blog/${b.slug}`, img: b.cover,
    })),
  ], [sugg]);

  const go = (item: FlatItem) => {
    setOpen(false);
    if (item.productId && onPickProduct) { onPickProduct(item.productId); return; }
    onNavigate?.(); router.push(item.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
    else if (e.key === "Enter" && open && active >= 0 && items[active]) { e.preventDefault(); go(items[active]); }
    else if (e.key === "Escape") { setOpen(false); setActive(-1); }
  };

  let lastGroup = "";
  return (
    <div className="sa-wrap" ref={boxRef}>
      <input
        value={value} autoFocus={autoFocus} className={inputClassName}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
        placeholder={placeholder} aria-label="Search products"
        role="combobox" aria-expanded={open && items.length > 0}
        aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
      />
      {open && value.trim().length >= 2 && (
        <div className="sa-drop" id={listId} role="listbox" aria-label="Search suggestions">
          {items.length === 0 ? (
            <p className="sa-empty">Nothing matches — try “hoodie”, “tee” or “cap”.</p>
          ) : items.map((item, i) => {
            const head = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={item.key}>
                {head && <p className="sa-group">{head}</p>}
                <button type="button" id={`${listId}-${i}`} role="option" aria-selected={active === i}
                  className={`sa-item${active === i ? " on" : ""}`}
                  onMouseEnter={() => setActive(i)} onClick={() => go(item)}>
                  {item.img
                    ? <Image src={item.img} alt="" width={44} height={44} sizes="44px" loading="lazy" />
                    : <span className="sa-dot" aria-hidden="true" />}
                  <span><b>{item.label}</b><small>{item.sub}</small></span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
