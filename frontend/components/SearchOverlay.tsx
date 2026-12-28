"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SearchAutocomplete from "./SearchAutocomplete";

interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
  onSelectProduct: (id: string) => void;
}

export default function SearchOverlay({ open, onClose, onSelectProduct }: SearchOverlayProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");

  useEffect(() => { if (!open) setQuery(""); }, [open ]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="search-overlay open" id="searchOverlay" role="dialog" aria-modal="true" aria-label="Search products">
      <div className="wrap">
        <div className="search-box search-suggest-box">
          <SearchAutocomplete
            value={query} onChange={setQuery} autoFocus
            placeholder="Search the drop…"
            onNavigate={onClose}
            onPickProduct={(id) => { onClose(); onSelectProduct(id); }}
          />
          <button className="icon-btn" id="searchClose" aria-label="Close search" onClick={onClose}>
            <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <p className="sa-empty" style={{ textAlign: "center" }}>
          Products, categories and journal stories — use ↑ ↓ and Enter, or{" "}
          <button type="button" className="pg-textlink" style={{ background: "none", border: 0, cursor: "pointer" }}
            onClick={() => { onClose(); router.push(query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : "/shop"); }}>
            see all results in the shop →
          </button>
        </p>
      </div>
    </div>
  );
}
