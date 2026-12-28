"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { byId, formatTaka, type BagItem, type Size } from "@/lib/catalog";

interface BagDrawerProps {
  open: boolean;
  items: BagItem[];
  onClose: () => void;
  onChangeQty: (id: string, size: Size, delta: number, variantId?: string) => void;
  onRemove: (id: string, size: Size, variantId?: string) => void;
  onCheckout: () => void;
}

export default function BagDrawer({
  open,
  items,
  onClose,
  onChangeQty,
  onRemove,
  onCheckout,
}: BagDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (open) {
      window.setTimeout(() => closeBtnRef.current?.focus({ preventScroll: true }), 80);
    }
  }, [open]);

  const total = items.reduce(
    (sum, item) => sum + (item.price ?? byId(item.id).price) * item.qty,
    0
  );

  return (
    <>
      <div
        className={`scrim${open ? " on" : ""}`}
        id="scrim"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`drawer${open ? " open" : ""}`}
        id="bagDrawer"
        role="dialog"
        aria-modal="true"
        aria-label="Shopping bag"
      >
        <div className="drawer-head">
          <h3 className="display">Your Bag</h3>
          <button
            className="icon-btn"
            id="bagClose"
            ref={closeBtnRef}
            aria-label="Close bag"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="bag-items" id="bagItems">
          {!items.length ? (
            <div className="bag-empty">
              <img src="/images/fabriklo-asset-091867.png" alt="" />
              <br />
              Your bag is empty.
              <br />
              Spin the orbit and find your piece.
            </div>
          ) : (
            items.map((item) => {
              const p = byId(item.id);
              return (
                <div className="bag-item" key={`${item.id}-${item.variantId ?? item.colour ?? ""}-${item.size}`}>
                  <img src={p.img} alt={p.name} />
                  <div className="grow">
                    <b>{p.name}</b>
                    <small>{item.colour ? `${item.colour} · ` : ""}Size {item.size}</small>
                    <div className="bag-qty">
                      <button
                        aria-label={`Decrease quantity of ${p.name}`}
                        onClick={() => onChangeQty(item.id, item.size, -1, item.variantId)}
                      >
                        −
                      </button>
                      <span>{item.qty}</span>
                      <button
                        aria-label={`Increase quantity of ${p.name}`}
                        onClick={() => onChangeQty(item.id, item.size, 1, item.variantId)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <span className="price">{formatTaka((item.price ?? p.price) * item.qty)}</span>
                  <button
                    className="remove"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => onRemove(item.id, item.size, item.variantId)}
                  >
                    ✕
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="drawer-foot">
          <div className="row">
            <span>Total</span>
            <b id="bagTotal">{formatTaka(total)}</b>
          </div>
          <button
            className="cta"
            id="checkoutBtn"
            onClick={() => {
              if (items.length === 0) {
                onCheckout();
                return;
              }
              onClose();
              router.push("/cart");
            }}
          >
            <span>Checkout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
