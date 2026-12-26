"use client";

import { useEffect, useRef } from "react";

export default function CustomCursor() {
  const curRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const cur = curRef.current;
    if (!cur || !window.matchMedia("(pointer:fine)").matches) return;

    let cx = window.innerWidth / 2;
    let cy = window.innerHeight / 2;
    let tx = cx;
    let ty = cy;
    let rafId = 0;

    const tick = () => {
      const dx = tx - cx;
      const dy = ty - cy;
      cx += dx * 0.22;
      cy += dy * 0.22;
      cur.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0) translate(-50%,-50%)`;

      // Sleep when cursor has settled instead of spinning RAF forever
      if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const onMove = (e: MouseEvent) => {
      tx = e.clientX;
      ty = e.clientY;
      cur.style.opacity = "1";
      const target = e.target as Element | null;
      cur.classList.toggle("on-dark", Boolean(target?.closest(".story")));
      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    const onOver = (e: MouseEvent) => {
      const target = e.target as Element | null;
      cur.classList.toggle(
        "big",
        Boolean(
          target?.closest(
            "a,button,.orbit-stage,.rail-viewport,.book-viewport"
          )
        )
      );
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("mouseover", onOver, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseover", onOver);
    };
  }, []);

  return <div id="cursor" ref={curRef} aria-hidden="true" />;
}
