"use client";

import { useEffect, useState } from "react";
import { prefersReducedMotion } from "@/lib/bag-choreography";

const SLICE_OFFSETS = [
  [-320, -180, -34],
  [340, -140, 28],
  [-380, 40, 22],
  [320, 160, -26],
  [-240, 240, 32],
] as const;

export default function Preloader() {
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);
  const [removed, setRemoved] = useState(false);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    let finished = false;
    let hideTimer: number | null = null;
    let removeTimer: number | null = null;

    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearInterval(iv);
      window.clearTimeout(maxTimer);
      setProgress(100);
      hideTimer = window.setTimeout(() => {
        setDone(true);
        removeTimer = window.setTimeout(() => setRemoved(true), 950);
      }, reduced ? 0 : 380);
    };

    const iv = window.setInterval(() => {
      setProgress((p) => {
        const next = Math.min(100, p + Math.random() * 18);
        if (next >= 100) finish();
        return next;
      });
    }, 100);

    const maxTimer = window.setTimeout(finish, 2400);

    return () => {
      window.clearInterval(iv);
      window.clearTimeout(maxTimer);
      if (hideTimer) window.clearTimeout(hideTimer);
      if (removeTimer) window.clearTimeout(removeTimer);
    };
  }, []);

  if (removed) return null;

  const skip = () => {
    setProgress(100);
    setDone(true);
    window.setTimeout(() => setRemoved(true), 900);
  };

  return (
    <div
      id="preloader"
      className={done ? "done" : undefined}
      role="button"
      aria-label="Skip intro"
      tabIndex={0}
      onClick={skip}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") skip();
      }}
    >
      <div className="pre-mark" id="preMark" aria-hidden="true">
        {SLICE_OFFSETS.map(([tx, ty, rot], i) => (
          <div
            key={i}
            className="pre-slice"
            style={
              {
                ["--i" as string]: i,
                ["--tx" as string]: `${tx}px`,
                ["--ty" as string]: `${ty}px`,
                ["--rot" as string]: `${rot}deg`,
                ["--d" as string]: `${i * 110}ms`,
              } as React.CSSProperties
            }
          >
            <img src="/images/fabriklo-asset-091867.png" alt="" />
          </div>
        ))}
      </div>
      <div className="pre-word">
        Fabriklo <em>— It&apos;s you</em>
      </div>
      <div className="pre-bar">
        <i id="preBarFill" style={{ width: `${progress}%` }} />
      </div>
      <div className="pre-skip">Tap to skip</div>
    </div>
  );
}
