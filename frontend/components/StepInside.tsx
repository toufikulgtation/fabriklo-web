"use client";

import { useEffect, useRef } from "react";
import { byId, formatTaka, type Size } from "@/lib/catalog";

interface StepInsideProps {
  onAddWithBagDrop: (opts: {
    id: string;
    size: Size;
    sourceEl: Element | null;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
  }) => Promise<boolean>;
}

const NICHE_IDS = ["overshirt", "denim", "sweatshirt", "polo", "knit", "stripe"];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => t * t * (3 - 2 * t);

export default function StepInside({ onAddWithBagDrop }: StepInsideProps) {
  const outerRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const imgRefs = useRef<Record<string, HTMLImageElement | null>>({});

  useEffect(() => {
    const outer = outerRef.current;
    const stage = stageRef.current;
    const track = trackRef.current;
    if (!outer || !stage || !track) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      stage.classList.add("si-static");
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = outer.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      const p = total > 0 ? clamp01(-rect.top / total) : 0;
      const gate = easeInOut(clamp01(p / 0.22));
      const pan = easeInOut(clamp01((p - 0.2) / 0.72));
      const maxPan = Math.max(0, track.scrollWidth - window.innerWidth);
      stage.style.setProperty("--si-gate", gate.toFixed(4));
      stage.style.setProperty("--si-pan", `${(-pan * maxPan).toFixed(1)}px`);
      stage.style.setProperty("--si-pan-p", pan.toFixed(4));
      stage.style.setProperty("--si-p", p.toFixed(4));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const add = (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const btn = e.currentTarget;
    const label = btn.querySelector<HTMLElement>(".si-add-label");
    void onAddWithBagDrop({
      id,
      size: "M",
      sourceEl: imgRefs.current[id] ?? null,
      button: btn,
      labelEl: label,
    });
  };

  const gateFace = (
    <>
      <div className="si-gate-bg" aria-hidden="true" />
      <img
        className="si-gate-garment"
        src={byId("overshirt").img}
        alt=""
        draggable={false}
      />
      <div className="si-gate-word display" aria-hidden="true">
        FABRIKLO
      </div>
      <div className="si-gate-tag" aria-hidden="true">
        STEP INSIDE
      </div>
    </>
  );

  return (
    <section className="si-outer" id="step-inside" ref={outerRef} aria-label="Step inside the Fabriklo boutique">
      <div className="si-stage" ref={stageRef}>
        {/* boutique wall behind the gate */}
        <div className="si-wall">
          <div className="si-wall-sign display" aria-hidden="true">
            FABRIKLO
          </div>
          <div className="si-track" ref={trackRef}>
            <div className="si-intro">
              <span className="si-kicker">The Boutique</span>
              <h2 className="display">
                Step
                <br />
                <em>inside</em>
              </h2>
              <p>Keep scrolling — the rail is waiting.</p>
            </div>

            {NICHE_IDS.map((id, i) => {
              const p = byId(id);
              return (
                <article className="si-niche" key={id}>
                  <div className="si-arch">
                    <span className="si-niche-num">{String(i + 1).padStart(2, "0")}</span>
                    <span className="si-rail" aria-hidden="true" />
                    <span className="si-hook" aria-hidden="true" />
                    <img
                      ref={(el) => {
                        imgRefs.current[id] = el;
                      }}
                      src={p.img}
                      alt={p.name}
                      draggable={false}
                    />
                    <span className="si-floor-shadow" aria-hidden="true" />
                  </div>
                  <div className="si-label">
                    <div>
                      <h3>{p.name}</h3>
                      <span className="si-price">{formatTaka(p.price)} · Demo price</span>
                    </div>
                    <button
                      type="button"
                      className="si-add"
                      onClick={(e) => add(id, e)}
                      aria-label={`Add ${p.name} to bag`}
                    >
                      <span className="si-add-label">Add to Bag</span>
                    </button>
                  </div>
                </article>
              );
            })}

            {/* plinth dip: accessories */}
            <article className="si-niche si-plinth-niche">
              <div className="si-arch si-arch-low">
                <span className="si-niche-num">07</span>
                <img
                  className="si-plinth-cap"
                  ref={(el) => {
                    imgRefs.current["cap"] = el;
                  }}
                  src={byId("cap").img}
                  alt={byId("cap").name}
                  draggable={false}
                />
                <div className="si-plinth" aria-hidden="true" />
                <img
                  className="si-plinth-shoes"
                  ref={(el) => {
                    imgRefs.current["sneakers"] = el;
                  }}
                  src={byId("sneakers").img}
                  alt={byId("sneakers").name}
                  draggable={false}
                />
                <span className="si-floor-shadow" aria-hidden="true" />
              </div>
              <div className="si-label">
                <div>
                  <h3>Finishing touches</h3>
                  <span className="si-price">
                    Cap {formatTaka(byId("cap").price)} · Sneakers {formatTaka(byId("sneakers").price)}
                  </span>
                </div>
                <button
                  type="button"
                  className="si-add"
                  onClick={(e) => add("sneakers", e)}
                  aria-label="Add Signal Court Sneakers to bag"
                >
                  <span className="si-add-label">Add to Bag</span>
                </button>
              </div>
            </article>

            <div className="si-end">
              <span className="si-kicker">Fabriklo</span>
              <h2 className="display">
                Not for everyone.
                <br />
                <em>Always for you!</em>
              </h2>
              <a className="si-cta" href="#shop">
                Shop the drop →
              </a>
            </div>
          </div>
          <div className="si-progress" aria-hidden="true">
            <i />
          </div>
        </div>

        {/* zipper gate */}
        <div className="si-gate si-gate-left" aria-hidden="true">
          {gateFace}
        </div>
        <div className="si-gate si-gate-right" aria-hidden="true">
          {gateFace}
        </div>
        <div className="si-zipper" aria-hidden="true">
          <span className="si-zip-teeth" />
          <span className="si-zip-pull" />
        </div>
        <div className="si-hint" aria-hidden="true">
          <span>Scroll to unzip</span>
          <i />
        </div>
      </div>
    </section>
  );
}
