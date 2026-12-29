"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SIZES, formatTaka, type Size } from "@/lib/catalog";
import {
  DEFAULT_CONTENT,
  DEFAULT_HERO_SLIDES,
  DEFAULT_HERO_TAGLINE,
  type HeroSlide,
  type HomepageContent,
} from "@/lib/content";
import { prefersReducedMotion } from "@/lib/bag-choreography";
import HeroFabricWave from "./HeroFabricWave";

interface HeroOrbitProps {
  /** Active hero slides from /api/content; defaults to the 6 orbit garments. */
  slides?: HeroSlide[];
  content?: HomepageContent;
  onAddWithBagDrop: (opts: {
    id: string;
    size: Size;
    sourceEl: Element | null;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
  }) => Promise<boolean>;
}

export default function HeroOrbit({
  slides: slidesProp,
  content = DEFAULT_CONTENT,
  onAddWithBagDrop,
}: HeroOrbitProps) {
  const slides = slidesProp?.length ? slidesProp : DEFAULT_HERO_SLIDES;
  const count = slides.length;
  const STEP = (Math.PI * 2) / count;
  const heroRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const nameRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const addBtnRef = useRef<HTMLButtonElement | null>(null);
  const addLabelRef = useRef<HTMLSpanElement | null>(null);

  const [frontIdx, setFrontIdx] = useState(0);
  const [inspectedIdx, setInspectedIdx] = useState<number | null>(null);
  const [size, setSize] = useState<Size>("M");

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
      let delta = (((i - cur) % count) + count) % count;
      if (delta > count / 2) delta -= count;
      targetRot = rotation - delta * STEP;
      lastInteract = performance.now();
      ensureLoop();
    };
    goToRef.current = goTo;
    interactRef.current = () => {
      lastInteract = performance.now();
    };

    const onPointerDown = (e: PointerEvent) => {
      // Let the View Details link receive native click/navigation without pointer capture
      if ((e.target as Element | null)?.closest(".orbit-view-btn")) return;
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
      const depths: number[] = [];
      for (let i = 0; i < count; i++) {
        const a = i * STEP + rotation;
        const depth = (Math.cos(a) + 1) / 2;
        depths[i] = depth;
        if (depth > bestDepth) {
          bestDepth = depth;
          best = i;
        }
      }

      for (let i = 0; i < count; i++) {
        const el = itemRefs.current[i];
        if (!el) continue;
        const a = i * STEP + rotation;
        const depth = depths[i];
        const x = Math.sin(a) * rx + parX * 26 * depth;
        const y = Math.cos(a) * ry + parY * 16 * depth;
        const s = 0.42 + 0.72 * depth;
        const itemOpacity = 0.34 + 0.66 * depth;
        // Compositor-only transform + opacity (no continuous filter: blur jank!)
        el.style.transform = `translate3d(-50%,-50%,0) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${s.toFixed(3)})`;
        el.style.zIndex = String(Math.round(depth * 100));
        el.style.opacity = itemOpacity.toFixed(3);

        // Product name under its own garment: opacity is a function of the
        // orbit position, not a timer. It deepens gradually as the garment
        // approaches the middle, is fully dark at the middle, and melts
        // away as the garment leaves. depth^12 keeps neighbours faint so
        // two names never read as dark at once.
        const nameEl = nameRefs.current[i];
        if (nameEl) {
          const nameOpacity = reduced
            ? i === best
              ? 1
              : 0
            : Math.pow(depth, 12);
          // The name sits inside the item, whose own opacity multiplies it;
          // divide that back out so the curve above is what the eye sees.
          nameEl.style.opacity = Math.min(
            1,
            nameOpacity / itemOpacity
          ).toFixed(3);
          nameEl.style.visibility =
            nameOpacity < 0.01 ? "hidden" : "visible";
          nameEl.style.transform = `translate3d(-50%, ${((1 - nameOpacity) * 10).toFixed(1)}px, 0)`;
        }
      }

      if (best !== frontIdxRef.current) {
        frontIdxRef.current = best;
        setFrontIdx(best);
        setInspectedIdx(null);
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
    // Rebuild orbit geometry when the slide set changes (API load).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const activeSlide = slides[Math.min(frontIdx, count - 1)];
  const ctaLabel = activeSlide.ctaText ?? "Add to Bag";

  const handleHeroAdd = async () => {
    if (!activeSlide.productId) return;
    const imgEl = itemRefs.current[frontIdx]?.querySelector("img") ?? null;
    const ok = await onAddWithBagDrop({
      id: activeSlide.productId,
      size,
      sourceEl: imgEl,
      button: addBtnRef.current,
      labelEl: addLabelRef.current,
    });
    if (ok) {
      if (addTimerRef.current) window.clearTimeout(addTimerRef.current);
      addTimerRef.current = window.setTimeout(() => {
        addBtnRef.current?.classList.remove("is-done");
        if (addLabelRef.current) addLabelRef.current.textContent = ctaLabel;
      }, 1500);
    }
  };

  return (
    <section className="hero" id="hero" ref={heroRef}>
      <HeroFabricWave hostRef={heroRef} />
      <img
        className="hero-ghost"
        src="/brand/fabriklo-wordmark.svg"
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{
          width: "min(78vw, 1180px)",
          maxWidth: "none",
          height: "auto",
          opacity: 0.16,
          left: "50%",
          top: "14%",
          transform: "translateX(-50%)",
        }}
      />
      <div className="wrap hero-top">
        <div className="label">
          {content.heroKicker === DEFAULT_CONTENT.heroKicker ? (
            <>
              New Season <b>·</b> Drop 01
              <br />
              <span style={{ letterSpacing: ".22em" }}>Stitched in colour</span>
            </>
          ) : (
            content.heroKicker
          )}
        </div>
        <p className="hero-tag">
          {content.heroTagline === DEFAULT_HERO_TAGLINE ? (
            <>
              We are not for all,
              <br />
              <em>but we are for you.</em>
            </>
          ) : (
            content.heroTagline
          )}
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
          {slides.map((p, i) => {
            const isInspected = inspectedIdx === i && frontIdx === i;
            return (
              <div
                key={p.id}
                className={`orbit-item${isInspected ? " is-inspected" : ""}`}
                data-orbit-idx={i}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                aria-label={`Focus ${p.title}`}
              >
                <img
                  src={p.image}
                  alt={p.title}
                  draggable={false}
                  style={{ objectFit: "contain", objectPosition: "center" }}
                />
                <span
                  className="orbit-name display"
                  aria-hidden="true"
                  ref={(el) => {
                    nameRefs.current[i] = el;
                  }}
                >
                  {p.short}
                </span>
                {isInspected && (
                  <Link
                    className="orbit-view-btn"
                    href={p.ctaUrl ?? `/products/${p.productId ?? p.id}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    View Details →
                  </Link>
                )}
              </div>
            );
          })}
        </div>
        <h1 className="hero-sr-only" aria-live="polite">
          {activeSlide.title}
        </h1>
      </div>

      <div className="wrap hero-bottom">
        <div className="hero-meta">
          <span className="label">{content.heroMetaLabel}</span>
          <p>{content.heroMetaText}</p>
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
              goToRef.current((frontIdx - 1 + count) % count)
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
              <small>/ {String(count).padStart(2, "0")}</small>
            </div>
            <div
              className="dots"
              id="orbitDots"
              style={{ marginTop: "8px" }}
            >
              {slides.map((p, i) => (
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
            onClick={() => goToRef.current((frontIdx + 1) % count)}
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
                {activeSlide.title}
              </div>
              <div className="buy-sub" id="buySub">
                {activeSlide.tagline}
                
              </div>
            </div>
            {activeSlide.price !== undefined && (
              <div className="buy-price" id="buyPrice">
                {formatTaka(activeSlide.price)}
              </div>
            )}
          </div>
          {activeSlide.productId && (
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
          )}
          {activeSlide.productId ? (
            <button
              className="cta"
              id="heroAdd"
              ref={addBtnRef}
              onClick={handleHeroAdd}
            >
              <span ref={addLabelRef}>{ctaLabel}</span>
            </button>
          ) : (
            <Link className="cta" id="heroAdd" href={activeSlide.ctaUrl ?? "/shop"}>
              <span>{activeSlide.ctaText ?? "Shop Now"}</span>
            </Link>
          )}
        </div>
      </div>
    </section >
  );
}
