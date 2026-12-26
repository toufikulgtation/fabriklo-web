"use client";

import { useEffect, useRef } from "react";

interface StitchDividerProps {
  d: string;
}

export default function StitchDivider({ d }: StitchDividerProps) {
  const pathRef = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    const path = pathRef.current;
    if (!path) return;

    const update = () => {
      const r = path.getBoundingClientRect();
      const prog = Math.max(
        0,
        Math.min(1, (window.innerHeight - r.top) / (window.innerHeight * 0.75))
      );
      path.style.clipPath = `inset(0 ${(1 - prog) * 100}% 0 0)`;
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <svg
      className="stitch-line wrap"
      viewBox="0 0 1200 60"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path ref={pathRef} className="stitch-path" d={d} />
    </svg>
  );
}
