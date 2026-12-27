"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LOOKS, SIZES, byId, formatTaka, type Size } from "@/lib/catalog";
import { prefersReducedMotion } from "@/lib/bag-choreography";

interface ShopTheLookProps {
  resetSignal: number;
  onToast: (message: string, boldPrefix?: string) => void;
  onAddBatchWithBagDrop: (opts: {
    entries: Array<{
      id: string;
      size: Size;
      qty?: number;
      sourceEl: Element | null;
      onDetach: () => void;
    }>;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
    addingLabel?: string;
    doneLabel?: string;
  }) => Promise<boolean>;
}

interface ThreadCoords {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
  h: number;
  colour: string;
}

const MINI_HANGER = (
  <svg viewBox="0 0 96 108" aria-hidden="true">
    <path className="arm" d="M48 34 L22 52" />
    <path className="arm" d="M48 34 L74 52" />
    <path
      className="hook"
      d="M48 34 L48 18 C48 10 43 5 37 5 C31 5 28 11 32 16 C35 20 40 20 42 17"
    />
    <circle className="joint" cx="48" cy="34" r="3" />
  </svg>
);

export default function ShopTheLook({
  resetSignal,
  onToast,
  onAddBatchWithBagDrop,
}: ShopTheLookProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const modelRef = useRef<HTMLImageElement | null>(null);
  const pinRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const completeBtnRef = useRef<HTMLButtonElement | null>(null);
  const completeLabelRef = useRef<HTMLSpanElement | null>(null);
  const switchTimerRef = useRef<number | null>(null);

  const [lookIdx, setLookIdx] = useState(0);
  const [titleAnimKey, setTitleAnimKey] = useState(0);
  const [switching, setSwitching] = useState(false);
  const [focusedPiece, setFocusedPiece] = useState<number>(-1);
  const [lookTaken, setLookTaken] = useState<Set<number>>(() => new Set());
  const [lookSizes, setLookSizes] = useState<Size[]>(["M", "M", "M"]);
  const [lookBusy, setLookBusy] = useState(false);
  const [thread, setThread] = useState<ThreadCoords | null>(null);

  const look = LOOKS[lookIdx];
  const isLightBg = look.bg.toLowerCase() === "#7dc28d";

  // Live dashed SVG stitch thread linking the hovered/selected hotspot pin -> hang-tag card
  const updateThread = useCallback(
    (pieceIdx: number, currentLookIdx: number) => {
      if (
        pieceIdx < 0 ||
        typeof window === "undefined" ||
        window.innerWidth <= 980
      ) {
        setThread(null);
        return;
      }
      const grid = gridRef.current;
      const pin = pinRefs.current[pieceIdx];
      const card = cardRefs.current[pieceIdx];
      if (!grid || !pin || !card) {
        setThread(null);
        return;
      }

      const gr = grid.getBoundingClientRect();
      const pr = pin.getBoundingClientRect();
      const cr = card.getBoundingClientRect();
      const piece = LOOKS[currentLookIdx].pieces[pieceIdx];
      const product = piece ? byId(piece.id) : null;

      setThread({
        x1: pr.left + pr.width / 2 - gr.left,
        y1: pr.top + pr.height / 2 - gr.top,
        x2: cr.left - gr.left + 2,
        y2: cr.top + cr.height / 2 - gr.top,
        w: gr.width,
        h: gr.height,
        colour: product?.colourHex ?? "#ef3f37",
      });
    },
    []
  );

  useEffect(() => {
    updateThread(focusedPiece, lookIdx);
    if (focusedPiece < 0) return;
    const onResize = () => updateThread(focusedPiece, lookIdx);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [focusedPiece, lookIdx, updateThread]);

  // Subtle GPU mouse parallax on the editorial model stage
  useEffect(() => {
    const stage = stageRef.current;
    const model = modelRef.current;
    if (!stage || !model || prefersReducedMotion()) return;
    if (!window.matchMedia("(pointer:fine)").matches) return;

    const onMove = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      model.style.transform = `translate3d(${(px * 12).toFixed(1)}px,${(py * 8).toFixed(1)}px,0)`;
    };
    const onLeave = () => {
      model.style.transform = "";
    };

    stage.addEventListener("pointermove", onMove, { passive: true });
    stage.addEventListener("pointerleave", onLeave);
    return () => {
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
    };
  }, [lookIdx]);

  // Reset taken state when rail is restocked
  useEffect(() => {
    if (resetSignal === 0) return;
    setLookTaken(new Set());
    setLookSizes(["M", "M", "M"]);
    setFocusedPiece(-1);
  }, [resetSignal]);

  useEffect(() => {
    return () => {
      if (switchTimerRef.current) window.clearTimeout(switchTimerRef.current);
    };
  }, []);

  const handleSwitchLook = (idx: number) => {
    if (lookBusy || idx === lookIdx) return;
    if (switchTimerRef.current) window.clearTimeout(switchTimerRef.current);
    setFocusedPiece(-1);
    setThread(null);

    const apply = () => {
      setLookIdx(idx);
      setTitleAnimKey((k) => k + 1);
      setLookTaken(new Set());
      setLookSizes(["M", "M", "M"]);
      setSwitching(false);
    };

    if (prefersReducedMotion()) {
      apply();
      return;
    }

    setSwitching(true);
    switchTimerRef.current = window.setTimeout(apply, 220);
  };

  const markTaken = (i: number) => {
    setLookTaken((prev) => {
      const next = new Set(prev);
      next.add(i);
      return next;
    });
  };

  const handleAddPiece = async (i: number) => {
    if (lookTaken.has(i)) return; // queue handles busy flights
    markTaken(i); // optimistic: blocks double-add of same piece while queued
    const pc = look.pieces[i];
    const p = byId(pc.id);
    const card = cardRefs.current[i];
    const btn = card?.querySelector<HTMLButtonElement>(".tag-add") ?? null;
    const labelEl = btn?.querySelector("span") ?? null;
    const chosenSize = lookSizes[i];

    setLookBusy(true);
    try {
      const ok = await onAddBatchWithBagDrop({
        entries: [
          {
            id: p.id,
            size: chosenSize,
            sourceEl: card?.querySelector(".tag-garment") ?? null,
            onDetach: () => markTaken(i),
          },
        ],
        button: btn,
        labelEl,
        addingLabel: "Adding…",
        doneLabel: "✓ In Bag",
      });
      if (ok) {
        onToast(`· Size ${chosenSize} added to your bag`, p.name);
      }
    } finally {
      setLookBusy(false);
    }
  };

  const handleCompleteLook = async () => {
    // queue handles busy flights; taken pieces are filtered below
    const remaining = look.pieces
      .map((pc, i) => ({ pc, i }))
      .filter(({ i }) => !lookTaken.has(i));

    if (!remaining.length) {
      onToast("This look is already in your bag — switch looks or restock to replay");
      return;
    }

    remaining.forEach(({ i }) => markTaken(i));
    setLookBusy(true);
    try {
      const entries = remaining.map(({ pc, i }) => {
        const card = cardRefs.current[i];
        return {
          id: pc.id,
          size: lookSizes[i],
          sourceEl: card?.querySelector(".tag-garment") ?? null,
          onDetach: () => markTaken(i),
        };
      });

      const ok = await onAddBatchWithBagDrop({
        entries,
        button: completeBtnRef.current,
        labelEl: completeLabelRef.current,
        addingLabel: "Adding…",
        doneLabel: "✓ Whole Look Added",
      });
      if (ok) {
        onToast("— complete look in the bag", look.title);
      }
    } finally {
      setLookBusy(false);
    }
  };

  const remainingPieces = look.pieces.filter((_, i) => !lookTaken.has(i));
  const remainingTotal = remainingPieces.reduce(
    (sum, pc) => sum + byId(pc.id).price,
    0
  );
  const allTaken = remainingPieces.length === 0;
  const lookNum = String(lookIdx + 1).padStart(2, "0");

  // Smooth cubic bezier control points for the dashed stitch connector
  const threadPath = thread
    ? `M ${thread.x1.toFixed(1)} ${thread.y1.toFixed(1)} C ${(
        thread.x1 +
        (thread.x2 - thread.x1) * 0.55
      ).toFixed(1)} ${thread.y1.toFixed(1)}, ${(
        thread.x1 +
        (thread.x2 - thread.x1) * 0.45
      ).toFixed(1)} ${thread.y2.toFixed(1)}, ${thread.x2.toFixed(
        1
      )} ${thread.y2.toFixed(1)}`
    : "";

  return (
    <section className="look-sec look-editorial" id="look">
      <div className="wrap">
        <div className="sec-head" data-reveal>
          <div>
            <span className="label">02 — Shop the Look</span>
            <h2 className="display">
              Worn
              <br />
              <em>your</em> way
            </h2>
          </div>
          <p>
            Hover a piece or tap a pin to trace the stitch. Take one piece off
            its hanger — or drop the entire outfit into your bag in one tap.
          </p>
        </div>

        <div className="look-ed-grid" ref={gridRef}>
          {/* Live SVG dashed stitch thread connecting active pin -> hang-tag card */}
          {thread && (
            <svg
              className="look-thread"
              viewBox={`0 0 ${thread.w} ${thread.h}`}
              aria-hidden="true"
            >
              <path
                d={threadPath}
                stroke={thread.colour}
                strokeWidth="2.4"
                strokeDasharray="7 6"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx={thread.x2} cy={thread.y2} r="5" fill={thread.colour} />
              <circle
                cx={thread.x1}
                cy={thread.y1}
                r="8"
                fill="none"
                stroke={thread.colour}
                strokeWidth="2"
              />
            </svg>
          )}

          {/* Left: Bold Colour-Block Editorial Stage */}
          <div
            className={`look-stage look-ed-stage${switching ? " switching" : ""}${
              isLightBg ? " light-bg" : " dark-bg"
            }`}
            id="lookStage"
            ref={stageRef}
            style={{ background: look.bg }}
            data-reveal
          >
            {/* Giant outlined Anton look number behind the model */}
            <div className="look-ed-num display" aria-hidden="true">
              {lookNum}
            </div>

            <div className="look-ed-topbar">
              <span className="look-ed-pill">
                LOOK {lookNum} / {String(LOOKS.length).padStart(2, "0")}
              </span>
              <span className="look-ed-season">DROP 01</span>
            </div>

            <div className="look-ed-vertical" aria-hidden="true">
              {look.title.toUpperCase()} · FABRIKLO
            </div>

            <div className="stitch-frame" />

            <img
              ref={modelRef}
              className="model"
              id="lookModel"
              src={look.img}
              alt={`Model wearing ${look.title}`}
              draggable={false}
            />

            <div id="lookPins">
              {look.pieces.map((pc, i) => {
                const p = byId(pc.id);
                const isActive = focusedPiece === i;
                const isDim = focusedPiece >= 0 && !isActive;
                return (
                  <button
                    key={`${lookIdx}-${p.id}-${i}`}
                    ref={(el) => {
                      pinRefs.current[i] = el;
                    }}
                    className={`pin${isActive ? " on" : ""}${
                      isDim ? " dim" : ""
                    }`}
                    style={{
                      left: `${pc.x}%`,
                      top: `${pc.y}%`,
                    }}
                    aria-label={`Highlight ${p.name}`}
                    onMouseEnter={() => setFocusedPiece(i)}
                    onMouseLeave={() => setFocusedPiece(-1)}
                    onClick={() => {
                      setFocusedPiece((prev) => (prev === i ? -1 : i));
                      cardRefs.current[i]?.scrollIntoView({
                        behavior: prefersReducedMotion() ? "auto" : "smooth",
                        block: "nearest",
                      });
                    }}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Editorial Header + Thumbnail Switcher + Tactile Hang-Tag Cards */}
          <div className="look-ed-right" data-reveal>
            <div className="look-ed-head">
              <div className="look-ed-kicker-row">
                <span className="label" id="lookKicker">
                  {look.kicker}
                </span>
                <span className="look-ed-count">
                  {look.pieces.length} Pieces
                </span>
              </div>

              <h3
                key={titleAnimKey}
                className="display look-ed-title pop"
                id="lookTitle"
              >
                {look.title.split("").map((ch, j) => (
                  <span
                    key={j}
                    style={{ ["--i" as string]: j } as React.CSSProperties}
                  >
                    {ch === " " ? "\u00A0" : ch}
                  </span>
                ))}
              </h3>

              <p className="look-ed-desc" id="lookDesc">
                {look.desc}
              </p>

              {/* Visual Thumbnail Look Switcher */}
              <div
                className="look-thumb-switch"
                role="tablist"
                aria-label="Choose look"
              >
                {LOOKS.map((L, i) => {
                  const selected = i === lookIdx;
                  return (
                    <button
                      key={L.title}
                      role="tab"
                      aria-selected={selected}
                      className={`look-thumb${selected ? " on" : ""}`}
                      onClick={() => handleSwitchLook(i)}
                    >
                      <span
                        className="look-thumb-img"
                        style={{ background: L.bg }}
                      >
                        <img src={L.img} alt="" draggable={false} />
                      </span>
                      <span className="look-thumb-meta">
                        <small>0{i + 1}</small>
                        <b>{L.title}</b>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3 Spacious Tactile Hang-Tag Garment Cards */}
            <div className="tag-list">
              {look.pieces.map((pc, i) => {
                const p = byId(pc.id);
                const taken = lookTaken.has(i);
                const isActive = focusedPiece === i;
                const isDim = focusedPiece >= 0 && !isActive;

                return (
                  <div
                    key={`${lookIdx}-${p.id}-${i}`}
                    ref={(el) => {
                      cardRefs.current[i] = el;
                    }}
                    className={`tag-card${taken ? " taken" : ""}${
                      isActive ? " active" : ""
                    }${isDim ? " dim" : ""}`}
                    style={
                      {
                        ["--tag-accent" as string]: p.colourHex,
                      } as React.CSSProperties
                    }
                    onMouseEnter={() => setFocusedPiece(i)}
                    onMouseLeave={() => setFocusedPiece(-1)}
                  >
                    <span className="tag-accent-bar" aria-hidden="true" />

                    <div className="tag-hang">
                      {MINI_HANGER}
                      <img
                        className="tag-garment"
                        src={p.img}
                        alt={p.name}
                        draggable={false}
                      />
                    </div>

                    <div className="tag-body">
                      <div className="tag-top">
                        <span className="tag-num">0{i + 1}</span>
                        <span className="tag-cat">{p.cat}</span>
                      </div>
                      <h4 className="tag-name">{p.name}</h4>
                      <p className="tag-desc">{p.desc}</p>
                      <div
                        className="tag-sizes"
                        role="group"
                        aria-label={`Size for ${p.name}`}
                      >
                        {SIZES.map((s) => (
                          <button
                            key={s}
                            className={`tag-size${
                              lookSizes[i] === s ? " sel" : ""
                            }`}
                            onClick={() =>
                              setLookSizes((prev) =>
                                prev.map((val, idx) => (idx === i ? s : val))
                              )
                            }
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="tag-side">
                      <div className="tag-price">
                        <b>{formatTaka(p.price)}</b>
                        <small>demo</small>
                      </div>
                      <button
                        className={`tag-add${taken ? " is-done" : ""}`}
                        onClick={() => void handleAddPiece(i)}
                      >
                        <span>{taken ? "✓ Added" : "Add +"}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Editorial Complete-the-Look Summary Bar */}
            <div className="look-ed-footer">
              <div className="look-ed-total">
                <small>
                  {allTaken
                    ? "Outfit Complete"
                    : `Complete Set · ${remainingPieces.length} ${
                        remainingPieces.length === 1 ? "piece" : "pieces"
                      }`}
                </small>
                <b className="display">
                  {allTaken ? "IN BAG" : formatTaka(remainingTotal)}
                </b>
              </div>
              <button
                className={`look-ed-cta${allTaken ? " is-done" : ""}`}
                id="addLookBtn"
                ref={completeBtnRef}
                onClick={handleCompleteLook}
              >
                <span id="completeLabel" ref={completeLabelRef}>
                  {allTaken ? "✓ Whole Look Added" : "Add Whole Look →"}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
