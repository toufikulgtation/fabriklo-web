"use client";

import { useEffect, useRef, useState } from "react";
import { PRODUCTS, formatTaka } from "@/lib/catalog";

interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
  onSelectProduct: (id: string) => void;
}

export default function SearchOverlay({
  open,
  onClose,
  onSelectProduct,
}: SearchOverlayProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 80);
    } else {
      setQuery("");
    }
  }, [open]);

  const q = query.trim().toLowerCase();
  const hits = PRODUCTS.filter((p) =>
    `${p.name} ${p.cat} ${p.desc}`.toLowerCase().includes(q)
  );

  return (
    <div
      className={`search-overlay${open ? " open" : ""}`}
      id="searchOverlay"
      role="dialog"
      aria-modal="true"
      aria-label="Search products"
    >
      <div className="wrap">
        <div className="search-box">
          <input
            ref={inputRef}
            id="searchInput"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the drop…"
            aria-label="Search products"
          />
          <button
            className="icon-btn"
            id="searchClose"
            aria-label="Close search"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="search-results" id="searchResults">
          {hits.length ? (
            hits.map((p) => (
              <button
                key={p.id}
                className="search-hit"
                onClick={() => onSelectProduct(p.id)}
              >
                <img src={p.img} alt={p.name} />
                <span>
                  <b>{p.name}</b>
                  <small>
                    {formatTaka(p.price)} · {p.cat}
                  </small>
                </span>
              </button>
            ))
          ) : (
            <p style={{ color: "var(--muted)" }}>
              Nothing matches — try “hoodie”, “tee” or “cap”.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
