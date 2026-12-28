import { runBagDrop } from "./bag-choreography";
import { addToBag, bagCount, type AddToBagOptions } from "./store";
import type { Size } from "./catalog";

/**
 * Shared Add-to-Bag animation for the whole storefront.
 *
 * Every add (homepage sections already use the paper-bag choreography
 * directly; shop / categories / lookbook / fit-room page / product page /
 * wishlist / dashboard / blog / search cards all go through here) plays the
 * same sequence: the clicked product image arcs into the white Fabriklo
 * paper bag, the bag counts up, then flies to the header bag icon with a
 * bump, and a toast confirms. The bag write happens on landing
 * (onCommit), never before the animation.
 */
export interface BagAnimationEntry {
  id: string;
  size?: Size;
  qty?: number;
  sourceEl: Element | null;
  /** Actual clicked product image — required for admin-added products. */
  imgSrc?: string;
  addOptions?: AddToBagOptions;
  onDetach?: () => void;
}

export interface BagAnimationOptions {
  button?: HTMLElement | null;
  labelEl?: HTMLElement | null;
  addingLabel?: string;
  doneLabel?: string;
  /** Toast text shown after landing; omit for no toast. */
  toastLabel?: string;
  /**
   * Custom commit (e.g. product page keeps its own bag state). Defaults to
   * the shared localStorage bag via addToBag.
   */
  commit?: (entry: BagAnimationEntry) => void;
}

/** Paper-bag overlay markup — identical to components/PaperBagOverlay. */
export function ensureBagOverlay() {
  if (typeof document === "undefined") return;
  if (document.getElementById("bagFlight")) return;
  const flight = document.createElement("div");
  flight.id = "bagFlight";
  flight.setAttribute("aria-hidden", "true");
  flight.innerHTML = `
    <div class="bag-part back" id="bagBack">
      <span class="bag-handle l"></span>
      <span class="bag-handle r"></span>
      <div class="bag-mouth"></div>
    </div>
    <div class="bag-part front" id="bagFront">
      <div class="bag-body">
        <div class="bag-print">
          <img src="/images/fabriklo-asset-091867.png" alt="" />
          <b>FABRIKLO</b>
          <i>IT'S YOU</i>
        </div>
      </div>
    </div>
    <div class="bag-badge" id="bagBadge">0 / BAG</div>`;
  document.body.appendChild(flight);
}

export function showBagToast(label: string) {
  if (typeof document === "undefined") return;
  const toast = document.createElement("div");
  toast.className = "bag-toast";
  toast.setAttribute("role", "status");
  toast.textContent = `Added to your bag — ${label}`;
  document.body.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("on"));
  window.setTimeout(() => {
    toast.classList.remove("on");
    window.setTimeout(() => toast.remove(), 350);
  }, 2400);
}

/** Freeze/release the header badge while the paper bag is counting. */
function holdHeaderCount(count: number | null) {
  try {
    window.dispatchEvent(
      new CustomEvent("fabriklo-bag-hold", { detail: count })
    );
  } catch {
    /* ignore */
  }
}

export async function animateAddToBag(
  entries: BagAnimationEntry[],
  opts: BagAnimationOptions = {}
): Promise<boolean> {
  if (!entries.length || typeof document === "undefined") return false;
  ensureBagOverlay();
  let commitIdx = 0;
  const ok = await runBagDrop({
    entries: entries.map((e) => ({
      id: e.id,
      size: e.size ?? "M",
      qty: e.qty ?? 1,
      sourceEl: e.sourceEl,
      imgSrc: e.imgSrc,
      onDetach: e.onDetach,
    })),
    button: opts.button ?? null,
    labelEl: opts.labelEl ?? null,
    addingLabel: opts.addingLabel,
    doneLabel: opts.doneLabel,
    initialCount: bagCount(),
    onCommit: (id, size, qty) => {
      // Entries commit in order, one per landing.
      const entry = entries[commitIdx++] ?? { id, size, qty, sourceEl: null };
      if (opts.commit) opts.commit(entry);
      else addToBag(entry.id, entry.size ?? size, entry.qty ?? qty, entry.addOptions ?? {});
    },
    onHoldCount: holdHeaderCount,
  });
  if (ok && opts.toastLabel) showBagToast(opts.toastLabel);
  return ok;
}

/**
 * Legacy helper kept for any caller that already wrote the bag itself:
 * toast + header bump only, no second add.
 */
export function flyToBag(sourceEl: Element | null, imgSrc: string, label: string) {
  void sourceEl;
  void imgSrc;
  if (typeof document === "undefined") return;
  showBagToast(label);
  const target = document.querySelector('#bagBtn, .pg-actions a[href="/cart"]');
  target?.animate([{ transform: "scale(1.3)" }, { transform: "scale(1)" }], {
    duration: 380,
    easing: "cubic-bezier(.34,1.56,.64,1)",
  });
}
