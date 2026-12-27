"use client";

import { useEffect, useRef, useState } from "react";
import { SIZES, formatTaka, type Product, type Size } from "@/lib/catalog";

interface QuickViewProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (opts: {
    id: string;
    size: Size;
    qty: number;
    sourceEl: Element | null;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
  }) => Promise<boolean>;
  onToast: (message: string, boldPrefix?: string) => void;
}

export default function QuickView({
  product,
  onClose,
  onAddToCart,
  onToast,
}: QuickViewProps) {
  const [size, setSize] = useState<Size | null>(null);
  const [qty, setQty] = useState(1);
  const [sizeError, setSizeError] = useState(false);
  const [adding, setAdding] = useState(false);

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const addBtnRef = useRef<HTMLButtonElement | null>(null);
  const addLabelRef = useRef<HTMLSpanElement | null>(null);

  // Reset state & move focus into dialog when a product opens
  useEffect(() => {
    if (!product) return;
    setSize(null);
    setQty(1);
    setSizeError(false);
    setAdding(false);
    const t = window.setTimeout(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(t);
  }, [product]);

  // Esc closes QuickView
  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const handleAdd = async () => {
    // No busy guard: runBagDrop queues flights, so a second add
    // during the bag animation must queue instead of being dropped.
    if (!size) {
      setSizeError(true);
      onToast("Please pick a size (S–XL) before adding");
      return;
    }

    setAdding(true);
    try {
      const ok = await onAddToCart({
        id: product.id,
        size,
        qty,
        sourceEl: imgRef.current,
        button: addBtnRef.current,
        labelEl: addLabelRef.current,
      });
      if (ok) {
        onToast(`· Size ${size} × ${qty} added to bag`, product.name);
        window.setTimeout(() => {
          onClose();
        }, 280);
      }
    } finally {
      setAdding(false);
    }
  };

  return (
    <div
      className="uz-qv-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="uz-qv-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="uzQvTitle"
      >
        <button
          type="button"
          className="uz-qv-close icon-btn"
          ref={closeBtnRef}
          onClick={onClose}
          aria-label="Close product quick view"
        >
          <svg viewBox="0 0 24 24">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div className="uz-qv-media">
          <img
            ref={imgRef}
            src={product.img}
            alt={product.name}
            draggable={false}
          />
          <span className="uz-qv-cat">{product.cat}</span>
        </div>

        <div className="uz-qv-body">
          <div className="uz-qv-colour">
            <span
              className="uz-qv-swatch"
              style={{ background: product.colourHex }}
              aria-hidden="true"
            />
            <span>{product.colourName}</span>
          </div>

          <h3 className="display" id="uzQvTitle">
            {product.name}
          </h3>
          <p className="uz-qv-desc">{product.desc}</p>
          <div className="uz-qv-price">{formatTaka(product.price)}</div>

          <div className="uz-qv-field">
            <div className="uz-qv-label-row">
              <span className="label">Size *</span>
              {sizeError && !size && (
                <span className="uz-qv-error" role="alert">
                  Select a size
                </span>
              )}
            </div>
            <div className="uz-qv-sizes" role="group" aria-label="Choose size">
              {SIZES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={size === s}
                  className={`uz-qv-size${size === s ? " sel" : ""}${
                    sizeError && !size ? " needs-pick" : ""
                  }`}
                  onClick={() => {
                    setSize(s);
                    setSizeError(false);
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="uz-qv-field">
            <span className="label">Quantity</span>
            <div className="uz-qv-qty">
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
                onClick={() => setQty((q) => Math.min(10, q + 1))}
              >
                +
              </button>
            </div>
          </div>

          <button
            type="button"
            className="cta uz-qv-add"
            ref={addBtnRef}
            onClick={() => void handleAdd()}
            aria-busy={adding}
          >
            <span ref={addLabelRef}>
              {size
                ? `Add to Bag · ${formatTaka(product.price * qty)}`
                : "Select a Size to Add"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
