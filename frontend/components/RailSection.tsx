"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RAIL, SIZES, formatTaka, type Product, type Size } from "@/lib/catalog";
import {
  computeGarmentGeom,
  getBackTint,
  hangerSvgMarkup,
  unitMarkup,
} from "@/lib/garment-geometry";
import { prefersReducedMotion } from "@/lib/bag-choreography";
import ThreeGarmentViewer from "./ThreeGarmentViewer";

const EASE = "cubic-bezier(.22,1,.36,1)";

interface RailSectionProps {
  takenRail: Set<string>;
  onMarkTaken: (id: string) => void;
  onRestock: () => void;
  onToast: (message: string, boldPrefix?: string) => void;
  onAddWithBagDrop: (opts: {
    id: string;
    size: Size;
    qty: number;
    sourceEl: Element | null;
    onDetach: () => void;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
    addingLabel?: string;
    doneLabel?: string;
  }) => Promise<boolean>;
  closeSignal: number;
}

function HangerSvg({ product }: { product: Product }) {
  const g = computeGarmentGeom(product);
  const n = (v: number) => v.toFixed(1);
  return (
    <svg className="hanger" viewBox="0 0 300 388" aria-hidden="true">
      <path className="arm" d={`M150 ${n(g.apexY)} L${n(g.armLX)} ${n(g.armY)}`} />
      <path className="arm" d={`M150 ${n(g.apexY)} L${n(g.armRX)} ${n(g.armY)}`} />
      <path
        className="hook"
        d={`M150 ${n(g.apexY)} L150 48 C150 34 143 24 132 24 C119 24 112 35 117 46 C121 55 131 58 138 52`}
      />
      <circle className="joint" cx="150" cy={n(g.apexY)} r="5.5" />
    </svg>
  );
}

function flyClone(
  fromEl: Element,
  toRect: DOMRect,
  html: string,
  dur: number,
  done?: () => void
) {
  const from = fromEl.getBoundingClientRect();
  const clone = document.createElement("div");
  clone.className = "flip-clone";
  clone.innerHTML = html;
  clone.style.left = `${from.left}px`;
  clone.style.top = `${from.top}px`;
  clone.style.width = `${from.width}px`;
  clone.style.height = `${from.height}px`;
  document.body.appendChild(clone);

  const dx = toRect.left - from.left;
  const dy = toRect.top - from.top;
  const s = from.width ? toRect.width / from.width : 1;

  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      clone.style.transition = `transform ${dur}ms ${EASE}`;
      clone.style.transform = `translate3d(${dx}px,${dy}px,0) scale(${s})`;
    })
  );
  window.setTimeout(() => {
    clone.remove();
    done?.();
  }, dur + 40);
}

export default function RailSection({
  takenRail,
  onMarkTaken,
  onRestock,
  onToast,
  onAddWithBagDrop,
  closeSignal,
}: RailSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const vpRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const progRef = useRef<HTMLElement | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const unitRef = useRef<HTMLDivElement | null>(null);
  const spinCardRef = useRef<HTMLDivElement | null>(null);
  const spinFrontRef = useRef<HTMLDivElement | null>(null);
  const vShadowRef = useRef<HTMLSpanElement | null>(null);
  const degRef = useRef<HTMLElement | null>(null);
  const backBtnRef = useRef<HTMLButtonElement | null>(null);
  const addBtnRef = useRef<HTMLButtonElement | null>(null);
  const addLabelRef = useRef<HTMLSpanElement | null>(null);
  const detailInnerRef = useRef<HTMLDivElement | null>(null);

  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const swayRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadowRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const hangUnitRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [active, setActive] = useState(0);
  const [viewerProductIdx, setViewerProductIdx] = useState(0);
  const [centreIdx, setCentreIdx] = useState(0);
  const [viewing, setViewing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dSize, setDSize] = useState<Size>("M");
  const [qty, setQty] = useState(1);
  const [glbErrorId, setGlbErrorId] = useState<string | null>(null);
  const [panelSwap, setPanelSwap] = useState(false);

  // Refs for RAF physics (zero React re-renders per frame)
  const activeRef = useRef(0);
  const viewingRef = useRef(false);
  const busyRef = useRef(false);
  const bagBusyViewerRef = useRef(false);
  const takenRef = useRef(takenRail);
  takenRef.current = takenRail;

  const angleRef = useRef(0);
  const spinVelRef = useRef(0);
  const autoSpeedRef = useRef(0);
  const lastInteractRef = useRef(0);
  const angleTweenRef = useRef<{
    from: number;
    to: number;
    start: number;
    dur: number;
    onDone?: () => void;
  } | null>(null);

  const swapTimerRef = useRef<number | null>(null);
  const panelTimerRef = useRef<number | null>(null);
  const neighbourKickRef = useRef<number[]>(RAIL.map(() => 0));
  const railActionsRef = useRef<{
    prev: () => void;
    next: () => void;
    open: (idx: number) => void;
    close: () => void;
    step: (dir: 1 | -1) => void;
    nudgeAngle: (deg: number) => void;
  }>({
    prev: () => {},
    next: () => {},
    open: () => {},
    close: () => {},
    step: () => {},
    nudgeAngle: () => {},
  });

  const currentProduct = RAIL[active];
  const viewerProduct = RAIL[viewerProductIdx];
  const viewerGeom = computeGarmentGeom(viewerProduct);
  const viewerBackTint = getBackTint(viewerProduct);
  const useGlb =
    Boolean(viewerProduct.glbUrl) && glbErrorId !== viewerProduct.id;

  const handleGlbStatus = useCallback(
    (status: "loading" | "ready" | "error") => {
      if (status === "error") setGlbErrorId(viewerProduct.id);
    },
    [viewerProduct.id]
  );

  // Escape key closes viewer via closeSignal counter
  useEffect(() => {
    if (closeSignal > 0 && viewingRef.current) {
      railActionsRef.current.close();
    }
  }, [closeSignal]);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const vp = vpRef.current;
    const track = trackRef.current;
    const prog = progRef.current;
    const viewer = viewerRef.current;
    const unit = unitRef.current;
    const spinCard = spinCardRef.current;
    const vShadow = vShadowRef.current;
    const degEl = degRef.current;

    if (
      !section ||
      !stage ||
      !vp ||
      !track ||
      !prog ||
      !viewer ||
      !unit ||
      !spinCard ||
      !vShadow ||
      !degEl
    ) {
      return;
    }

    const reduced = prefersReducedMotion();

    // Cached layout metrics (refreshed only on resize — ZERO layout thrashing in RAF)
    let vpW = vp.clientWidth;
    let itemW = itemRefs.current[0]?.offsetWidth ?? 288;
    let gap = parseFloat(getComputedStyle(track).gap || "48");
    let pitch = itemW + gap;
    let minTx = 0;

    const recalcLayout = () => {
      vpW = vp.clientWidth;
      itemW = itemRefs.current[0]?.offsetWidth ?? 288;
      gap = parseFloat(getComputedStyle(track).gap || "48");
      pitch = itemW + gap;
      // Full edge-to-edge fill from the very first pixel (no empty left wall!)
      const edgePad = vpW < 640 ? 22 : vpW < 960 ? 32 : 48;
      track.style.paddingLeft = `${edgePad}px`;
      track.style.paddingRight = `${edgePad}px`;
      const totalTrackW =
        edgePad * 2 + RAIL.length * itemW + (RAIL.length - 1) * gap;
      minTx = Math.min(0, vpW - totalTrackW);
    };

    const clampTx = (v: number) => Math.max(minTx, Math.min(0, v));
    const idxToTx = (i: number) => clampTx(-i * pitch);
    const txToCentreIdx = (targetX: number) =>
      Math.max(0, Math.min(RAIL.length - 1, Math.round(-targetX / (pitch || 1))));

    // Per-garment independent spring pendulum state (organic cotton/fleece swing!)
    const pendAngle = RAIL.map(() => 0);
    const pendVel = RAIL.map(() => 0);
    const pendStiff = RAIL.map((_, i) => 0.048 + (i % 3) * 0.008);
    const pendDamp = RAIL.map((_, i) => 0.87 + (i % 4) * 0.012);
    let entrancePlayed = false;
    const entranceTimers: number[] = [];

    let x = 0;
    let tx = 0;
    let vel = 0;
    let prevX = 0;
    let lastCentre = -1;
    let lastDeg = -1;

    let dragging = false;
    let snapping = false;
    let downX = 0;
    let downY = 0;
    let downT = 0;
    let lastPX = 0;
    let lastPY = 0;
    let lastPT = 0;
    let moved = 0;
    let startTx = 0;
    let panStartX = 0;
    let flickDY = 0;
    let velY = 0;
    let dragMode: "flick" | "pan" | "dead" | null = null;
    let downItem: HTMLElement | null = null;
    let wheelTimer: number | null = null;

    let spinDrag = false;
    let lastSX = 0;
    let hoverUnit = false;

    recalcLayout();
    x = tx = idxToTx(0);

    const ro = new ResizeObserver(() => {
      const keepIdx = txToCentreIdx(tx);
      recalcLayout();
      tx = idxToTx(keepIdx);
      x = tx;
    });
    ro.observe(vp);

    const snap = () => {
      const i = txToCentreIdx(tx);
      tx = idxToTx(i);
      snapping = true;
    };

    const openViewer = (i: number) => {
      if (viewingRef.current || busyRef.current) return;
      const p = RAIL[i];
      if (takenRef.current.has(p.id)) {
        neighbourKickRef.current[i] += 3;
        onToast(
          "is already in your bag — restock the rail to hang it again",
          p.name
        );
        return;
      }

      activeRef.current = i;
      setActive(i);
      setViewerProductIdx(i);
      setDSize("M");
      setQty(1);
      setGlbErrorId(null);

      // Center rail item behind the spotlight
      tx = idxToTx(i);
      snapping = true;

      viewingRef.current = true;
      busyRef.current = true;
      angleRef.current = 0;
      spinVelRef.current = 0;
      autoSpeedRef.current = 0;
      angleTweenRef.current = null;
      lastInteractRef.current = performance.now();

      unit.classList.remove("on");
      setViewing(true);
      setClosing(false);

      const finish = () => {
        unit.classList.add("on");
        busyRef.current = false;
        window.setTimeout(
          () => backBtnRef.current?.focus({ preventScroll: true }),
          60
        );
      };

      if (reduced) {
        finish();
        return;
      }

      const hu = hangUnitRefs.current[i];
      if (!hu) {
        finish();
        return;
      }

      const toRect = unit.getBoundingClientRect();
      flyClone(hu, toRect, unitMarkup(p), 820, finish);
    };

    const closeViewer = () => {
      if (!viewingRef.current || busyRef.current || bagBusyViewerRef.current) {
        return;
      }
      busyRef.current = true;
      viewingRef.current = false;

      const idx = activeRef.current;
      const p = RAIL[idx];
      const item = itemRefs.current[idx];
      const hu = hangUnitRefs.current[idx];
      const flightHTML = takenRef.current.has(p.id)
        ? hangerSvgMarkup(p)
        : unitMarkup(p);

      const doFly = () => {
        setViewing(false);
        setClosing(true);
        unit.classList.remove("on");
        if (hu) hu.style.opacity = "0";

        const done = () => {
          if (hu) hu.style.opacity = "";
          setClosing(false);
          busyRef.current = false;
          if (takenRef.current.has(p.id)) {
            if (idx > 0) neighbourKickRef.current[idx - 1] -= 2.2;
            if (idx < RAIL.length - 1) neighbourKickRef.current[idx + 1] += 2.2;
          }
          item?.focus({ preventScroll: true });
        };

        if (reduced || !hu) {
          done();
          return;
        }
        const toRect = hu.getBoundingClientRect();
        flyClone(unit, toRect, flightHTML, 760, done);
      };

      const target = Math.round(angleRef.current / 360) * 360;
      if (!reduced && Math.abs(angleRef.current - target) > 2) {
        angleTweenRef.current = {
          from: angleRef.current,
          to: target,
          start: performance.now(),
          dur: 480,
          onDone: doFly,
        };
      } else {
        angleRef.current = target;
        doFly();
      }
    };

    const stepViewer = (dir: 1 | -1) => {
      if (!viewingRef.current || busyRef.current || bagBusyViewerRef.current) {
        return;
      }
      const nextIdx = (activeRef.current + dir + RAIL.length) % RAIL.length;
      activeRef.current = nextIdx;
      setActive(nextIdx);
      setDSize("M");
      setQty(1);
      setGlbErrorId(null);

      // Keep rail centred on the newly selected piece
      tx = idxToTx(nextIdx);
      snapping = true;

      // Token-safe panel crossfade (cancels stale timeouts on rapid clicks)
      if (panelTimerRef.current) window.clearTimeout(panelTimerRef.current);
      setPanelSwap(true);
      panelTimerRef.current = window.setTimeout(
        () => setPanelSwap(false),
        reduced ? 0 : 170
      );

      angleRef.current = dir * -38;
      spinVelRef.current = 0;
      autoSpeedRef.current = 0;
      angleTweenRef.current = {
        from: angleRef.current,
        to: 0,
        start: performance.now() + 120,
        dur: reduced ? 0 : 720,
      };
      lastInteractRef.current = performance.now();

      if (swapTimerRef.current) window.clearTimeout(swapTimerRef.current);

      if (reduced) {
        setViewerProductIdx(nextIdx);
        return;
      }

      unit.getAnimations().forEach((a) => a.cancel());
      unit.animate(
        [
          { opacity: 1, transform: "translate3d(0,0,0)" },
          { opacity: 0, transform: `translate3d(${-dir * 34}px,0,0)`, offset: 0.42 },
          { opacity: 0, transform: `translate3d(${dir * 34}px,0,0)`, offset: 0.58 },
          { opacity: 1, transform: "translate3d(0,0,0)" },
        ],
        { duration: 600, easing: EASE }
      );
      swapTimerRef.current = window.setTimeout(() => {
        setViewerProductIdx(nextIdx);
      }, 270);
    };

    const nudgeAngle = (deg: number) => {
      angleRef.current += deg;
      spinVelRef.current = 0;
      autoSpeedRef.current = 0;
      angleTweenRef.current = null;
      lastInteractRef.current = performance.now();
    };

    railActionsRef.current = {
      prev: () => {
        tx = idxToTx(txToCentreIdx(tx) - 1);
        snapping = true;
      },
      next: () => {
        tx = idxToTx(txToCentreIdx(tx) + 1);
        snapping = true;
      },
      open: openViewer,
      close: closeViewer,
      step: stepViewer,
      nudgeAngle,
    };

    /* ---------- Rail pointer drag / flick-down / wheel ---------- */
    const onRailPointerDown = (e: PointerEvent) => {
      if (viewingRef.current) return;
      if (e.pointerType === "mouse") e.preventDefault();
      window.getSelection()?.removeAllRanges();
      dragging = true;
      snapping = false;
      moved = 0;
      dragMode = null;
      flickDY = 0;
      velY = 0;
      downX = lastPX = e.clientX;
      downY = lastPY = e.clientY;
      downT = lastPT = performance.now();
      startTx = tx;
      vel = 0;
      downItem = (e.target as Element).closest<HTMLElement>(".rail-item");
      stage.classList.add("dragging");
      vp.setPointerCapture(e.pointerId);
    };

    const onRailPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dxT = e.clientX - downX;
      const dyT = e.clientY - downY;
      moved = Math.max(moved, Math.hypot(dxT, dyT));
      const now = performance.now();
      const dt = Math.max(1, now - lastPT);

      if (!dragMode && moved > 9) {
        const downIdx = downItem ? Number(downItem.dataset.i) : -1;
        if (
          downItem &&
          dyT > 9 &&
          dyT > Math.abs(dxT) * 1.15 &&
          !takenRef.current.has(RAIL[downIdx].id)
        ) {
          dragMode = "flick";
          downItem.classList.add("flicking");
          downItem.classList.remove("springing");
        } else if (Math.abs(dxT) > 9) {
          dragMode = "pan";
          panStartX = e.clientX;
          startTx = tx;
        } else if (dyT < -14) {
          dragMode = "dead";
        }
      }

      if (dragMode === "flick" && downItem) {
        const i = Number(downItem.dataset.i);
        flickDY = Math.max(0, dyT - 8);
        velY = velY * 0.65 + ((e.clientY - lastPY) / dt) * 0.35;
        const elastic = flickDY < 96 ? flickDY : 96 + (flickDY - 96) * 0.34;
        const scale = 1 + (Math.min(flickDY, 150) / 150) * 0.045;
        const tilt = Math.max(-3, Math.min(3, dxT * 0.03));
        const lift = downItem.querySelector<HTMLElement>(".lift");
        if (lift) {
          lift.style.transform = `translate3d(0,${elastic.toFixed(1)}px,0) scale(${scale.toFixed(3)}) rotate(${tilt.toFixed(2)}deg)`;
        }
        const push = Math.min(2.6, flickDY / 38);
        if (i > 0) neighbourKickRef.current[i - 1] = -push;
        if (i < RAIL.length - 1) neighbourKickRef.current[i + 1] = push;
      } else if (dragMode === "pan") {
        const raw = startTx + (e.clientX - panStartX);
        tx = raw > 0 ? raw * 0.35 : raw < minTx ? minTx + (raw - minTx) * 0.35 : raw;
        vel = vel * 0.7 + (((e.clientX - lastPX) / dt) * 16.6667) * 0.3;
      }

      lastPX = e.clientX;
      lastPY = e.clientY;
      lastPT = now;
    };

    const endRailDrag = () => {
      if (!dragging) return;
      dragging = false;
      stage.classList.remove("dragging");
      const mode = dragMode;
      dragMode = null;

      if (mode === "flick" && downItem) {
        const i = Number(downItem.dataset.i);
        const lift = downItem.querySelector<HTMLElement>(".lift");
        downItem.classList.remove("flicking");
        if (flickDY > 84 || (flickDY > 42 && velY > 0.85)) {
          tx = clampTx(tx);
          openViewer(i);
          if (lift) {
            lift.style.transition = "none";
            lift.style.transform = "";
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                lift.style.transition = "";
              })
            );
          }
          if (i > 0) neighbourKickRef.current[i - 1] -= 2;
          if (i < RAIL.length - 1) neighbourKickRef.current[i + 1] += 2;
        } else {
          const itemEl = downItem;
          itemEl.classList.add("springing");
          if (lift) lift.style.transform = "";
          if (flickDY > 18) neighbourKickRef.current[i] += 2.2;
          window.setTimeout(() => itemEl.classList.remove("springing"), 680);
        }
      } else {
        const tap = moved < 7 && performance.now() - downT < 600;
        if (tap && downItem) {
          tx = clampTx(tx);
          openViewer(Number(downItem.dataset.i));
        } else if (mode === "pan" && Math.abs(vel) < 0.6) {
          snap();
        } else if (mode === "pan") {
          snapping = false;
        }
      }
      downItem = null;
      flickDY = 0;
    };

    const onWheel = (e: WheelEvent) => {
      if (viewingRef.current) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        tx = clampTx(tx - e.deltaX);
        vel = 0;
        snapping = false;
        if (wheelTimer) window.clearTimeout(wheelTimer);
        wheelTimer = window.setTimeout(snap, 140);
      }
    };

    /* ---------- 360° viewer spin drag & keyboard ---------- */
    const onUnitEnter = (e: PointerEvent) => {
      if (e.pointerType === "mouse") hoverUnit = true;
    };
    const onUnitLeave = () => {
      hoverUnit = false;
    };
    const onViewerDown = (e: PointerEvent) => {
      if (!viewingRef.current || busyRef.current || bagBusyViewerRef.current) return;
      if ((e.target as Element).closest(".detail-panel,button")) return;
      if (e.pointerType === "mouse") e.preventDefault();
      window.getSelection()?.removeAllRanges();
      spinDrag = true;
      lastSX = e.clientX;
      spinVelRef.current = 0;
      angleTweenRef.current = null;
      autoSpeedRef.current = 0;
      lastInteractRef.current = performance.now();
      viewer.setPointerCapture(e.pointerId);
    };
    const onViewerMove = (e: PointerEvent) => {
      if (!spinDrag) return;
      const dx = e.clientX - lastSX;
      lastSX = e.clientX;
      angleRef.current += dx * 0.42;
      spinVelRef.current = spinVelRef.current * 0.65 + dx * 0.42 * 0.35;
      lastInteractRef.current = performance.now();
    };
    const endSpin = () => {
      spinDrag = false;
      lastInteractRef.current = performance.now();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!viewingRef.current) return;
      if ((e.target as Element | null)?.closest("input,textarea")) return;
      if (e.key === "ArrowRight") {
        if (e.shiftKey) nudgeAngle(30);
        else stepViewer(1);
      } else if (e.key === "ArrowLeft") {
        if (e.shiftKey) nudgeAngle(-30);
        else stepViewer(-1);
      } else if (e.key === "q" || e.key === "Q") {
        nudgeAngle(-30);
      } else if (e.key === "e" || e.key === "E") {
        nudgeAngle(30);
      }
    };

    vp.addEventListener("pointerdown", onRailPointerDown);
    vp.addEventListener("pointermove", onRailPointerMove);
    vp.addEventListener("pointerup", endRailDrag);
    vp.addEventListener("pointercancel", endRailDrag);
    vp.addEventListener("wheel", onWheel, { passive: false });
    unit.addEventListener("pointerenter", onUnitEnter);
    unit.addEventListener("pointerleave", onUnitLeave);
    viewer.addEventListener("pointerdown", onViewerDown);
    viewer.addEventListener("pointermove", onViewerMove);
    viewer.addEventListener("pointerup", endSpin);
    viewer.addEventListener("pointercancel", endSpin);
    window.addEventListener("keydown", onKeyDown);

    /* ---------- Animation loop with offscreen pause ---------- */
    let isVisible = true;
    let isTabActive = !document.hidden;
    let rafId = 0;
    let lastFrame = performance.now();

    const loop = (now: number) => {
      if (!isVisible || !isTabActive) {
        rafId = 0;
        return;
      }

      const dt = Math.min(50, Math.max(0, now - lastFrame));
      lastFrame = now;
      const f = dt / 16.6667;

      // Rail inertia + smooth magnetic center snap
      if (!dragging && !viewingRef.current) {
        if (Math.abs(vel) >= 0.6) {
          tx = clampTx(tx + vel * f);
          vel *= Math.pow(0.94, f);
          if (Math.abs(vel) < 0.6) snap();
        }
      }

      const k = 1 - Math.pow(snapping ? 0.89 : 0.81, f);
      x += (tx - x) * k;
      if (Math.abs(tx - x) < 0.05) x = tx;
      track.style.transform = `translate3d(${x.toFixed(2)}px,0,0)`;

      const range = -minTx;
      prog.style.width = `${
        range ? 10 + 90 * Math.max(0, Math.min(1, -x / range)) : 100
      }%`;

      const ci = txToCentreIdx(tx);
      if (ci !== lastCentre) {
        lastCentre = ci;
        setCentreIdx(ci);
      }

      // Independent damped spring pendulum per hanger + slide breeze twist!
      const vx = x - prevX;
      prevX = x;
      const clampedVx = Math.max(-28, Math.min(28, vx));

      for (let i = 0; i < RAIL.length; i++) {
        const sEl = swayRefs.current[i];
        if (!sEl) continue;

        neighbourKickRef.current[i] *= Math.pow(0.92, f);
        if (Math.abs(neighbourKickRef.current[i]) < 0.01) {
          neighbourKickRef.current[i] = 0;
        }

        const isTaken = takenRef.current.has(RAIL[i].id);
        // Stronger living breeze when at rest so hangers always feel subtly alive
        const amp = isTaken ? 2.5 : 1.9;
        const idle =
          reduced || viewingRef.current
            ? 0
            : Math.sin(now * 0.00125 * (0.86 + (i % 4) * 0.11) + i * 1.45) * amp;

        // Target lean lags behind slide velocity, with slight ripple phase per garment
        const slideTarget =
          reduced || viewingRef.current
            ? 0
            : Math.max(-13.5, Math.min(13.5, -clampedVx * (0.68 + (i % 3) * 0.12)));

        // Spring-damper integration (feels like physical cloth hanging on a steel rod)
        const target = slideTarget + idle + neighbourKickRef.current[i];
        const force = (target - pendAngle[i]) * pendStiff[i];
        pendVel[i] = (pendVel[i] + force * f) * Math.pow(pendDamp[i], f);
        pendAngle[i] += pendVel[i] * f;

        // Subtle 3D breeze turn & lift while sliding (GPU-composited only!)
        const twistY =
          reduced || viewingRef.current
            ? 0
            : Math.max(-16, Math.min(16, -clampedVx * 0.58 - pendAngle[i] * 0.35));
        const liftY =
          reduced || viewingRef.current
            ? 0
            : -Math.min(5, Math.abs(pendAngle[i]) * 0.28);

        sEl.style.transform = `perspective(900px) translate3d(0,${liftY.toFixed(2)}px,0) rotate(${pendAngle[i].toFixed(3)}deg) rotateY(${twistY.toFixed(2)}deg)`;

        // Keep ground shadow softly breathing in sync with each hanger's swing
        const shEl = shadowRefs.current[i];
        if (shEl) {
          const shift = -pendAngle[i] * 1.1;
          const stretch = 1 + Math.min(0.18, Math.abs(pendAngle[i]) * 0.015);
          shEl.style.transform = `translateX(calc(-50% + ${shift.toFixed(1)}px)) scaleX(${stretch.toFixed(3)})`;
        }
      }

      // 360° viewer rotation & shadow sync
      if (viewingRef.current || angleTweenRef.current) {
        const tween = angleTweenRef.current;
        if (tween) {
          const t = tween.dur
            ? Math.max(0, Math.min(1, (now - tween.start) / tween.dur))
            : 1;
          const eased = 1 - Math.pow(1 - t, 3);
          angleRef.current = tween.from + (tween.to - tween.from) * eased;
          if (t >= 1) {
            const cb = tween.onDone;
            angleTweenRef.current = null;
            lastInteractRef.current = now;
            cb?.();
          }
        } else if (viewingRef.current && !spinDrag) {
          angleRef.current += spinVelRef.current * f;
          spinVelRef.current *= Math.pow(0.95, f);
          if (Math.abs(spinVelRef.current) < 0.02) spinVelRef.current = 0;
          const want =
            !reduced &&
            !hoverUnit &&
            !bagBusyViewerRef.current &&
            now - lastInteractRef.current > 1100
              ? 0.3
              : 0;
          autoSpeedRef.current +=
            (want - autoSpeedRef.current) * Math.min(1, 0.03 * f);
          angleRef.current += autoSpeedRef.current * f;
        }

        const swayZ = reduced ? 0 : Math.sin(now * 0.0011) * 0.55;
        if (spinCard.dataset.webgl === "true") {
          spinCard.style.transform = "";
        } else {
          spinCard.style.transform = `rotateZ(${swayZ.toFixed(3)}deg) rotateY(${angleRef.current.toFixed(2)}deg)`;
        }
        const cosA = Math.cos((angleRef.current * Math.PI) / 180);
        vShadow.style.transform = `translateX(-50%) scaleX(${(0.32 + 0.68 * Math.abs(cosA)).toFixed(3)})`;

        const deg = Math.round(((angleRef.current % 360) + 360) % 360);
        if (deg !== lastDeg) {
          lastDeg = deg;
          degEl.textContent = `${deg}°`;
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    const ensureLoop = () => {
      if (!rafId && isVisible && isTabActive) {
        lastFrame = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible && isTabActive) {
          // Gentle staggered entrance ripple the first time the rail enters view
          if (!entrancePlayed && !reduced) {
            entrancePlayed = true;
            RAIL.forEach((_, i) => {
              const id = window.setTimeout(() => {
                pendVel[i] += i % 2 === 0 ? 1.65 : -1.35;
              }, i * 75);
              entranceTimers.push(id);
            });
          }
          ensureLoop();
        }
      },
      { threshold: 0.08 }
    );
    io.observe(section);

    const onVisibility = () => {
      isTabActive = !document.hidden;
      if (isVisible && isTabActive) ensureLoop();
    };
    document.addEventListener("visibilitychange", onVisibility);

    ensureLoop();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      entranceTimers.forEach((id) => window.clearTimeout(id));
      if (wheelTimer) window.clearTimeout(wheelTimer);
      if (swapTimerRef.current) window.clearTimeout(swapTimerRef.current);
      if (panelTimerRef.current) window.clearTimeout(panelTimerRef.current);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      vp.removeEventListener("pointerdown", onRailPointerDown);
      vp.removeEventListener("pointermove", onRailPointerMove);
      vp.removeEventListener("pointerup", endRailDrag);
      vp.removeEventListener("pointercancel", endRailDrag);
      vp.removeEventListener("wheel", onWheel);
      unit.removeEventListener("pointerenter", onUnitEnter);
      unit.removeEventListener("pointerleave", onUnitLeave);
      viewer.removeEventListener("pointerdown", onViewerDown);
      viewer.removeEventListener("pointermove", onViewerMove);
      viewer.removeEventListener("pointerup", endSpin);
      viewer.removeEventListener("pointercancel", endSpin);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onToast]);

  const handleDetailAdd = async () => {
    const p = RAIL[active];
    // queue handles busy flights; taken check below blocks re-adding same piece
    if (takenRail.has(p.id)) {
      onToast(
        "is already in your bag — hang it back to see the empty hanger",
        p.name
      );
      return;
    }

    bagBusyViewerRef.current = true;
    onMarkTaken(p.id); // optimistic so a queued second click cannot double-add
    try {
      const target = Math.round(angleRef.current / 360) * 360;
      if (!prefersReducedMotion() && Math.abs(angleRef.current - target) > 3) {
        angleTweenRef.current = {
          from: angleRef.current,
          to: target,
          start: performance.now(),
          dur: 460,
        };
        await new Promise((r) => window.setTimeout(r, 480));
      }
      angleRef.current = target;
      spinVelRef.current = 0;
      autoSpeedRef.current = 0;
      lastInteractRef.current = performance.now();

      const sourceEl = spinFrontRef.current?.querySelector(".garment") ?? unitRef.current;
      const ok = await onAddWithBagDrop({
        id: p.id,
        size: dSize,
        qty,
        sourceEl,
        button: addBtnRef.current,
        labelEl: addLabelRef.current,
        addingLabel: "Adding…",
        doneLabel: "In the Bag ✓",
        onDetach: () => {
          onMarkTaken(p.id);
          if (active > 0) neighbourKickRef.current[active - 1] -= 2.4;
          if (active < RAIL.length - 1) neighbourKickRef.current[active + 1] += 2.4;
        },
      });
      if (ok) {
        onToast(
          `×${qty} · Size ${dSize} added — hang it back and the empty hanger stays`,
          p.name
        );
      }
    } finally {
      bagBusyViewerRef.current = false;
    }
  };

  const handleRestock = () => {
    RAIL.forEach((_, i) => {
      neighbourKickRef.current[i] = (i % 2 ? 1 : -1) * 1.6;
    });
    onRestock();
    onToast("Every piece is hanging again.", "Rail restocked.");
  };

  const isCurrentTaken = takenRail.has(currentProduct.id);
  const isViewerTaken = takenRail.has(viewerProduct.id);

  return (
    <section className="rail-sec" id="rail" ref={sectionRef}>
      <div className="wrap sec-head" data-reveal>
        <div>
          <span className="label">01 — The Rail</span>
          <h2 className="display">
            Pull it
            <br />
            off the <em>rail</em>
          </h2>
        </div>
        <p>
          Drag the rail to browse. Flick any piece downward and it comes off
          the rail, hanger and all, into a 360° close-up — turn it around, pick
          a size, drop it in the bag. Bought pieces leave an empty hanger
          behind.
        </p>
      </div>

      <div className="wrap" data-reveal>
        <div
          className={`rail-stage${viewing ? " viewing" : ""}${
            closing ? " closing" : ""
          }`}
          id="railStage"
          ref={stageRef}
        >
          <div className="rail-line" aria-hidden="true" />

          <div
            className="rail-viewport"
            id="railViewport"
            ref={vpRef}
            aria-label="Clothing rail — drag to browse, flick a piece down for the 360 view"
          >
            <div className="rail-track" id="railTrack" ref={trackRef}>
              {RAIL.map((p, i) => {
                const g = computeGarmentGeom(p);
                const isTaken = takenRail.has(p.id);
                return (
                  <div
                    key={p.id}
                    className={`rail-item${isTaken ? " taken" : ""}${
                      viewing && i === active ? " is-active-viewer" : ""
                    }`}
                    data-i={i}
                    tabIndex={0}
                    role="button"
                    aria-label={
                      isTaken
                        ? `${p.name} — in your bag, empty hanger`
                        : `${p.name} — flick down for 360 view`
                    }
                    ref={(el) => {
                      itemRefs.current[i] = el;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        railActionsRef.current.open(i);
                      }
                    }}
                    onPointerEnter={(e) => {
                      if (e.pointerType !== "mouse" || viewingRef.current) return;
                      if (i > 0) neighbourKickRef.current[i - 1] -= 1.5;
                      if (i < RAIL.length - 1) neighbourKickRef.current[i + 1] += 1.5;
                    }}
                  >
                    <div className="lift">
                      <div
                        className="sway"
                        ref={(el) => {
                          swayRefs.current[i] = el;
                        }}
                      >
                        <div
                          className="hang-unit"
                          ref={(el) => {
                            hangUnitRefs.current[i] = el;
                          }}
                        >
                          <HangerSvg product={p} />
                          <img
                            className="garment"
                            src={p.img}
                            alt={p.name}
                            draggable={false}
                            style={{
                              left: g.leftPct,
                              top: g.topPct,
                              width: g.widthPct,
                            }}
                          />
                          <span
                            className="g-shadow"
                            ref={(el) => {
                              shadowRefs.current[i] = el;
                            }}
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="rail-label">
                      <b>{p.name}</b>
                      <span>{isTaken ? "In your bag ✓" : formatTaka(p.price)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            className="rail-restock"
            id="railRestock"
            title="Hang every piece back on the rail"
            onClick={handleRestock}
          >
            ↺ Restock rail
          </button>

          <div className="rail-controls">
            <button
              className="arrow-btn"
              id="railPrev"
              aria-label="Previous piece"
              onClick={() => railActionsRef.current.prev()}
            >
              <svg viewBox="0 0 24 24">
                <path d="M19 12H5m6-7-7 7 7 7" />
              </svg>
            </button>
            <span className="rail-counter">
              <span id="railIndex">
                {String(centreIdx + 1).padStart(2, "0")}
              </span>{" "}
              <small>/ {String(RAIL.length).padStart(2, "0")}</small>
            </span>
            <div className="rail-progress">
              <i id="railProgress" ref={progRef} />
            </div>
            <div className="rail-instructions" aria-hidden="true">
              Flick down to inspect
              <span>Drag to slide rail</span>
            </div>
            <button
              className="arrow-btn"
              id="railNext"
              aria-label="Next piece"
              onClick={() => railActionsRef.current.next()}
            >
              <svg viewBox="0 0 24 24">
                <path d="M5 12h14m-6-7 7 7-7 7" />
              </svg>
            </button>
          </div>

          <div className="viewer" id="viewer" ref={viewerRef}>
            <div
              className={`viewer-unit${isViewerTaken ? " taken" : ""}`}
              id="viewerUnit"
              ref={unitRef}
              aria-label="360 product view — drag to rotate"
            >
              <div className="spin-scene">
                <div
                  className="spin-card"
                  id="spinCard"
                  ref={spinCardRef}
                  data-webgl={useGlb ? "true" : "false"}
                >
                  {useGlb ? (
                    <ThreeGarmentViewer
                      product={viewerProduct}
                      angleDegRef={angleRef}
                      onStatusChange={handleGlbStatus}
                    />
                  ) : (
                    <>
                      {/* Original clean thin 2-sided spin card: crisp PNG front, stitched tinted back */}
                      <div
                        className="spin-face spin-front"
                        id="spinFront"
                        ref={spinFrontRef}
                      >
                        <HangerSvg product={viewerProduct} />
                        <img
                          className="garment"
                          src={viewerProduct.img}
                          alt={viewerProduct.name}
                          draggable={false}
                          style={{
                            left: viewerGeom.leftPct,
                            top: viewerGeom.topPct,
                            width: viewerGeom.widthPct,
                          }}
                        />
                      </div>

                      <div className="spin-face spin-back" id="spinBack">
                        <HangerSvg product={viewerProduct} />
                        <div
                          className="back-wrap"
                          aria-hidden="true"
                          style={{
                            left: viewerGeom.leftPct,
                            top: viewerGeom.topPct,
                            width: viewerGeom.widthPct,
                            aspectRatio: String(viewerGeom.fit.ar),
                          }}
                        >
                          <div
                            className="back-garment"
                            style={{
                              backgroundColor: viewerBackTint,
                              WebkitMaskImage: `url(${viewerProduct.img})`,
                              maskImage: `url(${viewerProduct.img})`,
                            }}
                          >
                            <span className="back-seam" />
                            <span className="back-label">
                              <b>FABRIKLO</b>
                              <i>IT&apos;S YOU</i>
                            </span>
                            <span className="back-hem" />
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
              <span className="v-shadow" id="vShadow" ref={vShadowRef} aria-hidden="true" />
            </div>

            <button
              className="rail-back"
              id="railBack"
              ref={backBtnRef}
              onClick={() => railActionsRef.current.close()}
            >
              ← Hang it back
            </button>

            <div className="spin-pill" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M20.5 12a8.5 8.5 0 1 1-2.5-6" />
                <path d="M21 3v5h-5" />
              </svg>
              <span>
                {useGlb ? "3D Model · Drag 360°" : "Drag to rotate 360°"}
              </span>
              <b id="spinDeg" ref={degRef}>
                0°
              </b>
            </div>

            <div
              className="detail-panel"
              id="detailPanel"
              aria-label="Product details"
            >
              <div
                className={`detail-inner${panelSwap ? " swap" : ""}`}
                id="detailInner"
                ref={detailInnerRef}
              >
                <div className="detail-top">
                  <span className="label" id="detailCat">
                    {currentProduct.cat} — The Rail
                  </span>
                  <span className="detail-count">
                    <span id="detailIndex">
                      {String(active + 1).padStart(2, "0")}
                    </span>{" "}
                    / {String(RAIL.length).padStart(2, "0")}
                  </span>
                </div>
                <h3 className="display" id="detailName">
                  {currentProduct.name}
                </h3>
                <p id="detailDesc">{currentProduct.desc}</p>
                <div className="rail-price-row">
                  <span className="rail-price" id="detailPrice">
                    {formatTaka(currentProduct.price)}
                  </span>
                  <span className="demo-tag">Demo</span>
                  <span className="detail-colour">
                    <span
                      className="swatch"
                      id="detailSwatch"
                      style={{ background: currentProduct.colourHex }}
                    />
                    <span id="detailColour">{currentProduct.colourName}</span>
                  </span>
                </div>
                <div className="detail-row">
                  <span className="detail-row-label">Size</span>
                  <div
                    className="d-sizes"
                    id="detailSizes"
                    role="group"
                    aria-label="Choose size"
                  >
                    {SIZES.map((s) => (
                      <button
                        key={s}
                        className={`d-size${dSize === s ? " sel" : ""}`}
                        onClick={() => setDSize(s)}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="detail-row">
                  <span className="detail-row-label">Qty</span>
                  <div className="qty">
                    <button
                      id="qtyMinus"
                      aria-label="Decrease quantity"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                    >
                      −
                    </button>
                    <span id="qtyVal">{qty}</span>
                    <button
                      id="qtyPlus"
                      aria-label="Increase quantity"
                      onClick={() => setQty((q) => Math.min(9, q + 1))}
                    >
                      +
                    </button>
                  </div>
                  <div className="detail-nav">
                    <button
                      className="arrow-btn"
                      id="detailPrev"
                      aria-label="Previous piece"
                      onClick={() => railActionsRef.current.step(-1)}
                    >
                      <svg viewBox="0 0 24 24">
                        <path d="M19 12H5m6-7-7 7 7 7" />
                      </svg>
                    </button>
                    <button
                      className="arrow-btn"
                      id="detailNext"
                      aria-label="Next piece"
                      onClick={() => railActionsRef.current.step(1)}
                    >
                      <svg viewBox="0 0 24 24">
                        <path d="M5 12h14m-6-7 7 7-7 7" />
                      </svg>
                    </button>
                  </div>
                </div>
                <button
                  className={`cta detail-add${isCurrentTaken ? " is-done" : ""}`}
                  id="detailAdd"
                  ref={addBtnRef}
                  onClick={handleDetailAdd}
                >
                  <span id="detailAddText" ref={addLabelRef}>
                    {isCurrentTaken
                      ? "In the Bag ✓"
                      : `Add to Bag — ${formatTaka(currentProduct.price * qty)}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
