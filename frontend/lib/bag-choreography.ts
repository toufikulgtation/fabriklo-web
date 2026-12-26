import { byId, type Size } from "./catalog";

export interface BagDropEntry {
  id: string;
  size?: Size;
  qty?: number;
  sourceEl: Element | null;
  onDetach?: () => void;
}

export interface BagDropOptions {
  entries: BagDropEntry[];
  button?: HTMLElement | null;
  labelEl?: HTMLElement | null;
  addingLabel?: string;
  doneLabel?: string;
  /** Current total bag item count before this sequence starts */
  initialCount: number;
  /** Called immediately when each garment lands inside the bag mouth */
  onCommit: (id: string, size: Size, qty: number) => void;
  /** Temporarily freezes / releases the displayed nav badge count */
  onHoldCount: (count: number | null) => void;
}

const EASE_OUT = "cubic-bezier(.22,1,.36,1)";

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let activeFlight = false;

export function isBagFlightBusy(): boolean {
  return activeFlight;
}

/**
 * Paper-bag drop choreography:
 * 1. White Fabriklo paper bag pops in centre-bottom.
 * 2. Each garment detaches from its source rect and arcs down *between*
 *    the bag's back and front layers into the mouth.
 * 3. Bag squashes & counts up ("N / BAG") on each catch.
 * 4. Bag flies to the nav #bagBtn icon and hands off the live count.
 */
export async function runBagDrop({
  entries,
  button,
  labelEl,
  addingLabel = "Adding…",
  doneLabel = "✓ Added",
  initialCount,
  onCommit,
  onHoldCount,
}: BagDropOptions): Promise<boolean> {
  if (activeFlight || !entries.length || typeof document === "undefined") {
    return false;
  }

  const reduced = prefersReducedMotion();
  const setLabel = (text: string) => {
    if (labelEl) labelEl.textContent = text;
  };

  activeFlight = true;
  button?.classList.add("is-adding");
  setLabel(addingLabel);

  const commitAll = () => {
    for (const en of entries) {
      en.onDetach?.();
      onCommit(en.id, en.size ?? "M", en.qty ?? 1);
    }
  };

  if (reduced) {
    commitAll();
    button?.classList.remove("is-adding");
    button?.classList.add("is-done");
    setLabel(doneLabel);
    activeFlight = false;
    return true;
  }

  const flight = document.getElementById("bagFlight");
  const back = document.getElementById("bagBack");
  const front = document.getElementById("bagFront");
  const badge = document.getElementById("bagBadge");
  const navBag = document.getElementById("bagBtn");

  if (!flight || !back || !front || !badge || !navBag) {
    commitAll();
    button?.classList.remove("is-adding");
    button?.classList.add("is-done");
    setLabel(doneLabel);
    activeFlight = false;
    return true;
  }

  const parts = [back, front];
  try {
    let landed = initialCount;
    onHoldCount(initialCount);

    flight.classList.add("on");
    parts.forEach((p) => p.getAnimations().forEach((a) => a.cancel()));
    badge.getAnimations().forEach((a) => a.cancel());
    badge.style.opacity = "0";
    badge.textContent = `${landed} / BAG`;

    const pop = parts.map((p) =>
      p.animate(
        [
          { transform: "translateY(90px) scale(.55)", opacity: 0 },
          { transform: "translateY(-14px) scale(1.07)", opacity: 1, offset: 0.62 },
          { transform: "translateY(4px) scale(.97,1.03)", opacity: 1, offset: 0.82 },
          { transform: "translateY(0) scale(1)", opacity: 1 },
        ],
        { duration: 600, easing: EASE_OUT, fill: "forwards" }
      )
    );
    await Promise.all(pop.map((a) => a.finished.catch(() => {})));

    const bagRect = front.getBoundingClientRect();
    const mouthX = bagRect.left + bagRect.width / 2;
    const mouthY = bagRect.top + bagRect.height * 0.246;

    for (let idx = 0; idx < entries.length; idx++) {
      const en = entries[idx];
      const src = en.sourceEl;
      const qty = en.qty ?? 1;
      const size = en.size ?? "M";
      const product = byId(en.id);

      if (src) {
        const r = src.getBoundingClientRect();
        const clone = document.createElement("img");
        clone.src = product.img;
        clone.alt = "";
        clone.className = "bag-drop-clone";
        clone.style.left = `${r.left}px`;
        clone.style.top = `${r.top}px`;
        clone.style.width = `${r.width}px`;
        clone.style.height = `${r.height}px`;
        flight.appendChild(clone);

        en.onDetach?.();

        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = mouthX - cx;
        const dy = mouthY - cy;
        const tilt = idx % 2 ? 7 : -7;

        const drop = clone.animate(
          [
            {
              transform: "translate(0,0) scale(1) rotate(0deg)",
              opacity: 1,
              easing: "cubic-bezier(.34,1.3,.64,1)",
            },
            {
              transform: `translate(${dx * 0.45}px,${dy * 0.18 - 46}px) scale(.72) rotate(${tilt * 0.6}deg)`,
              opacity: 1,
              offset: 0.38,
              easing: "cubic-bezier(.55,0,.85,.45)",
            },
            {
              transform: `translate(${dx}px,${dy + 26}px) scale(.34) rotate(${tilt}deg)`,
              opacity: 1,
              offset: 0.86,
              easing: "cubic-bezier(.55,0,.9,.6)",
            },
            {
              transform: `translate(${dx}px,${dy + 64}px) scale(.26) rotate(${tilt}deg)`,
              opacity: 0,
            },
          ],
          { duration: 780, fill: "forwards" }
        );
        await drop.finished.catch(() => {});
        clone.remove();
      } else {
        en.onDetach?.();
      }

      onCommit(en.id, size, qty);
      landed += qty;
      badge.textContent = `${landed} / BAG`;
      badge.animate(
        [
          { transform: "translateX(-50%) translateY(10px) scale(.6)", opacity: 0 },
          {
            transform: "translateX(-50%) translateY(-4px) scale(1.12)",
            opacity: 1,
            offset: 0.6,
          },
          { transform: "translateX(-50%) translateY(0) scale(1)", opacity: 1 },
        ],
        { duration: 400, easing: "cubic-bezier(.34,1.56,.64,1)", fill: "forwards" }
      );
      parts.forEach((p) =>
        p.animate(
          [
            { transform: "scale(1.06,.92)" },
            { transform: "scale(.98,1.03)", offset: 0.55 },
            { transform: "scale(1,1)" },
          ],
          { duration: 440, easing: EASE_OUT, fill: "forwards" }
        )
      );

      if (idx < entries.length - 1) await waitMs(220);
    }

    await waitMs(460);

    const icon = navBag.getBoundingClientRect();
    const cur = front.getBoundingClientRect();
    const fdx = icon.left + icon.width / 2 - (cur.left + cur.width / 2);
    const fdy = icon.top + icon.height / 2 - (cur.top + cur.height * 0.72);

    badge.animate(
      [
        { transform: "translateX(-50%) scale(1)", opacity: 1 },
        { transform: "translateX(-50%) translateY(-16px) scale(.7)", opacity: 0 },
      ],
      { duration: 300, easing: "ease-in", fill: "forwards" }
    );

    const flyAnim = parts.map((p) =>
      p.animate(
        [
          {
            transform: "translate(0,0) scale(1)",
            opacity: 1,
            easing: "cubic-bezier(.5,0,.75,.4)",
          },
          {
            transform: `translate(${fdx * 0.55}px,${fdy * 0.45 - 70}px) scale(.55) rotate(-4deg)`,
            opacity: 1,
            offset: 0.55,
            easing: "cubic-bezier(.55,0,.85,.5)",
          },
          {
            transform: `translate(${fdx}px,${fdy}px) scale(.1) rotate(3deg)`,
            opacity: 0.15,
          },
        ],
        { duration: 680, fill: "forwards" }
      )
    );
    await Promise.all(flyAnim.map((a) => a.finished.catch(() => {})));

    flight.classList.remove("on");
    parts.forEach((p) => p.getAnimations().forEach((a) => a.cancel()));
    badge.getAnimations().forEach((a) => a.cancel());
    badge.style.opacity = "0";
    onHoldCount(null);

    navBag.animate([{ transform: "scale(1.22)" }, { transform: "scale(1)" }], {
      duration: 360,
      easing: "cubic-bezier(.34,1.56,.64,1)",
    });

    button?.classList.remove("is-adding");
    button?.classList.add("is-done");
    setLabel(doneLabel);
    return true;
  } finally {
    onHoldCount(null);
    activeFlight = false;
  }
}
