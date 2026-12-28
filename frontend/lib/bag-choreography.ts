import { byId, type Size } from "./catalog";

export interface BagDropEntry {
  id: string;
  size?: Size;
  qty?: number;
  sourceEl: Element | null;
  /** Actual clicked product image (admin products are not in the static catalog). */
  imgSrc?: string;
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
/** Serializes bag flights: a click during a flight queues instead of dropping. */
let flightQueue: Promise<unknown> = Promise.resolve();
/** Last landed total, so a queued flight counts from the right number. */
let lastLandedTotal: number | null = null;

export function isBagFlightBusy(): boolean {
  return activeFlight;
}

/**
 * Wait for an animation, but never forever: WAAPI `finished` can stay
 * pending indefinitely (hidden tab, element unrendered, cancelled fill),
 * which used to hang the whole sequence with activeFlight stuck on.
 */
function awaitAnim(anim: Animation, durationMs: number): Promise<void> {
  return Promise.race([
    anim.finished.then(
      () => undefined,
      () => undefined
    ),
    waitMs(durationMs + 350),
  ]);
}

/**
 * Paper-bag drop choreography:
 * 1. White Fabriklo paper bag pops in centre-bottom.
 * 2. Each garment detaches from its source rect and arcs down *between*
 *    the bag's back and front layers into the mouth.
 * 3. Bag squashes & counts up ("N / BAG") on each catch.
 * 4. Bag flies to the nav #bagBtn icon and hands off the live count.
 */
export function runBagDrop(opts: BagDropOptions): Promise<boolean> {
  if (!opts.entries.length || typeof document === "undefined") {
    return Promise.resolve(false);
  }
  const queuedBehind = activeFlight;
  const run = flightQueue.then(() => runBagDropOnce(opts, queuedBehind));
  // Keep the queue alive even if a flight somehow rejects.
  flightQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function runBagDropOnce(
  {
    entries,
    button,
    labelEl,
    addingLabel = "Adding…",
    doneLabel = "✓ Added",
    initialCount,
    onCommit,
    onHoldCount,
  }: BagDropOptions,
  queuedBehind: boolean
): Promise<boolean> {
  // A queued flight starts from where the previous one landed, not the
  // stale count captured at click time.
  const startCount =
    queuedBehind && lastLandedTotal !== null ? lastLandedTotal : initialCount;

  const reduced = prefersReducedMotion();
  const setLabel = (text: string) => {
    if (labelEl) labelEl.textContent = text;
  };

  activeFlight = true;
  lastLandedTotal = startCount;
  button?.classList.add("is-adding");
  setLabel(addingLabel);

  const committed = new Set<number>();
  const commitEntry = (idx: number) => {
    if (committed.has(idx)) return;
    committed.add(idx);
    const en = entries[idx];
    onCommit(en.id, en.size ?? "M", en.qty ?? 1);
    lastLandedTotal = (lastLandedTotal ?? startCount) + (en.qty ?? 1);
  };
  const commitAll = () => {
    entries.forEach((en, idx) => {
      if (!committed.has(idx)) en.onDetach?.();
      commitEntry(idx);
    });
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
  const navBag = document.getElementById("bagBtn") ?? document.querySelector('.pg-actions a[href="/cart"]');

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
    let landed = startCount;
    onHoldCount(startCount);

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
    await Promise.all(pop.map((a) => awaitAnim(a, 600)));

    const bagRect = front.getBoundingClientRect();
    const mouthX = bagRect.left + bagRect.width / 2;
    const mouthY = bagRect.top + bagRect.height * 0.246;

    for (let idx = 0; idx < entries.length; idx++) {
      const en = entries[idx];
      const src = en.sourceEl;
      const qty = en.qty ?? 1;
      const product = byId(en.id);

      const srcRect = src?.isConnected ? src.getBoundingClientRect() : null;
      if (src && srcRect && srcRect.width > 0 && srcRect.height > 0) {
        const r = srcRect;
        const clone = document.createElement("img");
        clone.src = en.imgSrc || product.img;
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
        await awaitAnim(drop, 780);
        clone.remove();
      } else {
        en.onDetach?.();
      }

      commitEntry(idx);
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
    await Promise.all(flyAnim.map((a) => awaitAnim(a, 680)));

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
  } catch {
    // Never lose the add or wedge the choreography on an animation error.
    commitAll();
    button?.classList.remove("is-adding");
    button?.classList.add("is-done");
    setLabel(doneLabel);
    return true;
  } finally {
    // Guaranteed cleanup on every path: overlay off, fill-forwards
    // animations cancelled, stray clones removed, count released.
    flight.classList.remove("on");
    flight
      .querySelectorAll(".bag-drop-clone")
      .forEach((clone) => clone.remove());
    parts.forEach((p) => p.getAnimations().forEach((a) => a.cancel()));
    badge.getAnimations().forEach((a) => a.cancel());
    badge.style.opacity = "0";
    button?.classList.remove("is-adding");
    onHoldCount(null);
    activeFlight = false;
  }
}
