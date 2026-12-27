"use client";

import { useEffect, useRef, useState } from "react";
import { ORBIT, SIZES, formatTaka, type Size } from "@/lib/catalog";
import { prefersReducedMotion } from "@/lib/bag-choreography";
import HeroFabricWave from "./HeroFabricWave";

interface HeroOrbitProps {
  onAddWithBagDrop: (opts: {
    id: string;
    size: Size;
    sourceEl: Element | null;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
  }) => Promise<boolean>;
}

const STEP = (Math.PI * 2) / ORBIT.length;

export default function HeroOrbit({ onAddWithBagDrop }: HeroOrbitProps) {
  const heroRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const addBtnRef = useRef<HTMLButtonElement | null>(null);
  const addLabelRef = useRef<HTMLSpanElement | null>(null);

  const [frontIdx, setFrontIdx] = useState(0);
  const [inspectedIdx, setInspectedIdx] = useState<number | null>(null);
  const [size, setSize] = useState<Size>("M");
  const [nameAnimKey, setNameAnimKey] = useState(0);

  const goToRef = useRef<(idx: number) => void>(() => { });
  const interactRef = useRef<() => void>(() => { });
  const frontIdxRef = useRef(0);
  const addTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const hero = heroRef.current;
    const stage = stageRef.current;
    const ring = ringRef.current;
    if (!hero || !stage || !ring) return;

    const reduced = prefersReducedMotion();
    let rotation = 0;
    let velocity = 0;
    let targetRot: number | null = null;
    let dragging = false;
    let lastX = 0;
    let dragDist = 0;
    let lastInteract = 0;
    let parX = 0;
    let parY = 0;
    let parTX = 0;
    let parTY = 0;

    // Cache stage geometry outside the animation frame to avoid layout thrashing
    let stageW = stage.clientWidth;
    let stageH = stage.clientHeight;
    let rx = Math.min(460, stageW * (stageW < 640 ? 0.355 : 0.4));
    let ry = Math.min(120, stageH * 0.2);

    const updateMetrics = () => {
      stageW = stage.clientWidth;
      stageH = stage.clientHeight;
      rx = Math.min(460, stageW * (stageW < 640 ? 0.355 : 0.4));
      ry = Math.min(120, stageH * 0.2);
      ring.style.width = `${rx * 2}px`;
      ring.style.height = `${ry * 2}px`;
    };
    updateMetrics();

    const ro = new ResizeObserver(updateMetrics);
    ro.observe(stage);

    const goTo = (i: number) => {
      const cur = -rotation / STEP;
      let delta = (((i - cur) % ORBIT.length) + ORBIT.length) % ORBIT.length;
      if (delta > ORBIT.length / 2) delta -= ORBIT.length;
      targetRot = rotation - delta * STEP;
      lastInteract = performance.now();
      ensureLoop();
    };
    goToRef.current = goTo;
    interactRef.current = () => {
      lastInteract = performance.now();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") e.preventDefault();
      window.getSelection()?.removeAllRanges();
      // Allow direct clicks on side garments without breaking drag
      dragging = true;
      lastX = e.clientX;
      dragDist = 0;
      velocity = 0;
      targetRot = null;
      lastInteract = performance.now();
      stage.setPointerCapture(e.pointerId);
      ensureLoop();
    };

    const onPointerMove = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      if (r.width && r.height) {
        parTX = (e.clientX - r.left) / r.width - 0.5;
        parTY = (e.clientY - r.top) / r.height - 0.5;
      }
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      dragDist += Math.abs(dx);
      rotation += dx * 0.0052;
      velocity = dx * 0.0052;
      lastInteract = performance.now();
    };

    const endDrag = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      lastInteract = performance.now();
      // If user tapped a side garment, rotate it to front; if front garment, toggle View Details button
      if (dragDist < 7) {
        const el = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest<HTMLElement>("[data-orbit-idx]");
        if (el) {
          const idx = Number(el.dataset.orbitIdx);
          if (!Number.isNaN(idx)) {
            if (idx !== frontIdxRef.current) {
              setInspectedIdx(null);
              goTo(idx);
            } else {
              setInspectedIdx((prev) => (prev === idx ? null : idx));
            }
          }
        }
      }
    };

    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);

    let isVisible = true;
    let isTabActive = !document.hidden;
    let rafId = 0;
    let lastFrame = performance.now();

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible && isTabActive) ensureLoop();
      },
      { threshold: 0.01 }
    );
    io.observe(hero);

    const onVisibility = () => {
      isTabActive = !document.hidden;
      if (isVisible && isTabActive) ensureLoop();
    };
    document.addEventListener("visibilitychange", onVisibility);

    function renderPositions() {
      let best = 0;
      let bestDepth = -1;
      for (let i = 0; i < ORBIT.length; i++) {
        const el = itemRefs.current[i];
        if (!el) continue;
        const a = i * STEP + rotation;
        const depth = (Math.cos(a) + 1) / 2;
        if (depth > bestDepth) {
          bestDepth = depth;
          best = i;
        }
        const x = Math.sin(a) * rx + parX * 26 * depth;
        const y = Math.cos(a) * ry + parY * 16 * depth;
        const s = 0.42 + 0.72 * depth;
        // Compositor-only transform + opacity (no continuous filter: blur jank!)
        el.style.transform = `translate3d(-50%,-50%,0) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${s.toFixed(3)})`;
        el.style.zIndex = String(Math.round(depth * 100));
        el.style.opacity = (0.34 + 0.66 * depth).toFixed(3);
      }

      if (best !== frontIdxRef.current) {
        frontIdxRef.current = best;
        setFrontIdx(best);
        setInspectedIdx(null);
        setNameAnimKey((k) => k + 1);
      }
    }

    function frame(now: number) {
      if (!isVisible || !isTabActive) {
        rafId = 0;
        return;
      }

      // Delta-time normalized to 60fps so 120Hz/144Hz displays behave identically
      const dt = Math.min(50, Math.max(0, now - lastFrame));
      lastFrame = now;
      const f = dt / 16.6667;

      if (targetRot !== null) {
        const k = 1 - Math.pow(0.915, f);
        rotation += (targetRot - rotation) * k;
        if (Math.abs(targetRot - rotation) < 0.0008) {
          rotation = targetRot;
          targetRot = null;
        }
      } else if (!dragging) {
        if (Math.abs(velocity) > 0.0004) {
          rotation += velocity * f;
          velocity *= Math.pow(0.94, f);
        } else if (!reduced && now - lastInteract > 3200) {
          rotation -= 0.0016 * f;
        } else if (!reduced && now - lastInteract > 900) {
          const snap = Math.round(rotation / STEP) * STEP;
          const k = 1 - Math.pow(0.94, f);
          rotation += (snap - rotation) * k;
        }
      }

      const pk = 1 - Math.pow(0.95, f);
      parX += (parTX - parX) * pk;
      parY += (parTY - parY) * pk;

      renderPositions();
      rafId = requestAnimationFrame(frame);
    }

    function ensureLoop() {
      if (!rafId && isVisible && isTabActive) {
        lastFrame = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    }

    renderPositions();
    ensureLoop();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerup", endDrag);
      stage.removeEventListener("pointercancel", endDrag);
      if (addTimerRef.current) window.clearTimeout(addTimerRef.current);
    };
  }, []);

  const activeProduct = ORBIT[frontIdx];

  const handleHeroAdd = async () => {
    const imgEl = itemRefs.current[frontIdx]?.querySelector("img") ?? null;
    const ok = await onAddWithBagDrop({
      id: activeProduct.id,
      size,
      sourceEl: imgEl,
      button: addBtnRef.current,
      labelEl: addLabelRef.current,
    });
    if (ok) {
      if (addTimerRef.current) window.clearTimeout(addTimerRef.current);
      addTimerRef.current = window.setTimeout(() => {
        addBtnRef.current?.classList.remove("is-done");
        if (addLabelRef.current) addLabelRef.current.textContent = "Add to Bag";
      }, 1500);
    }
  };

  return (
    <section className="hero" id="hero" ref={heroRef}>
      <HeroFabricWave hostRef={heroRef} />
        <div className="hero-ghost" aria-hidden="true">
          <img
            src="/brand/fabriklo-wordmark-outline.png"
            alt=""
            draggable={false}
          />
        </div>
        <div className="wrap hero-top">
          <div className="label">
            New Season <b>·</b> Drop 01
            <br />
            <span style={{ letterSpacing: ".22em" }}>Stitched in colour</span>
          </div>
          <p className="hero-tag">
            Not for everyone.
            <br />
            <em>Always for you!</em>
          </p>
        </div>

        <div
          className="orbit-stage"
          id="orbitStage"
          ref={stageRef}
          aria-label="Drag to spin the collection"
        >
          <div className="orbit-ring" id="orbitRing" ref={ringRef} />
          <div id="orbitItems">
            {ORBIT.map((p, i) => {
              const isInspected = inspectedIdx === i && frontIdx === i;
              return (
                <div
                  key={p.id}
                  className={`orbit-item${isInspected ? " is-inspected" : ""}`}
                  data-orbit-idx={i}
                  ref={(el) => {
                    itemRefs.current[i] = el;
                  }}
                  aria-label={`Focus ${p.name}`}
                >
                  <img src={p.img} alt={p.name} draggable={false} />
                  {isInspected && (
                    <a
                      className="orbit-view-btn"
                      href={`/products/${p.id}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onPointerUp={(e) => e.stopPropagation()}
                    >
                      View Details →
                    </a>
                  )}
                </div>
              );
            })}
          </div>
          <h1
            key={nameAnimKey}
            className="hero-name display pop"
            id="heroName"
            aria-live="polite"
          >
            {activeProduct.short.split("").map((ch, j) => (
              <span
                key={j}
                style={{ ["--i" as string]: j } as React.CSSProperties}
              >
                {ch === " " ? "\u00A0" : ch}
              </span>
            ))}
          </h1>
        </div>

        <div className="wrap hero-bottom">
          <div className="hero-meta">
            <span className="label">The Orbit Edit</span>
            <p>
              Six pieces, one ring. Spin the collection, stop on the one that
              feels like you — then make it yours.
            </p>
            <div className="drag-hint">
              <span>Drag</span>
              <span className="track">
                <i />
              </span>
              <span>to spin</span>
            </div>
          </div>

          <div className="hero-nav">
            <button
              className="arrow-btn"
              id="orbitPrev"
              aria-label="Previous piece"
              onClick={() =>
                goToRef.current((frontIdx - 1 + ORBIT.length) % ORBIT.length)
              }
            >
              <svg viewBox="0 0 24 24">
                <path d="M19 12H5m6-7-7 7 7 7" />
              </svg>
            </button>
            <div>
              <div className="hero-index">
                <span id="orbitIndex">
                  {String(frontIdx + 1).padStart(2, "0")}
                </span>{" "}
                <small>/ {String(ORBIT.length).padStart(2, "0")}</small>
              </div>
              <div
                className="dots"
                id="orbitDots"
                style={{ marginTop: "8px" }}
              >
                {ORBIT.map((p, i) => (
                  <i
                    key={p.id}
                    className={i === frontIdx ? "on" : undefined}
                    onClick={() => goToRef.current(i)}
                  />
                ))}
              </div>
            </div>
            <button
              className="arrow-btn"
              id="orbitNext"
              aria-label="Next piece"
              onClick={() => goToRef.current((frontIdx + 1) % ORBIT.length)}
            >
              <svg viewBox="0 0 24 24">
                <path d="M5 12h14m-6-7 7 7-7 7" />
              </svg>
            </button>
          </div>

          <div className="buy-panel">
            <div className="buy-row">
              <div>
                <div className="buy-name" id="buyName">
                  {activeProduct.name}
                </div>
                <div className="buy-sub" id="buySub">
                  {activeProduct.desc} · Demo price
                </div>
              </div>
              <div className="buy-price" id="buyPrice">
                {formatTaka(activeProduct.price)}
              </div>
            </div>
            <div
              className="sizes"
              id="sizeRow"
              role="group"
              aria-label="Choose size"
            >
              {SIZES.map((s) => (
                <button
                  key={s}
                  className={`size${size === s ? " sel" : ""}`}
                  onClick={() => {
                    setSize(s);
                    interactRef.current();
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
            <button
              className="cta"
              id="heroAdd"
              ref={addBtnRef}
              onClick={handleHeroAdd}
            >
              <span ref={addLabelRef}>Add to Bag</span>
            </button>
          </div>
        </div>
    </section>
  );
}
