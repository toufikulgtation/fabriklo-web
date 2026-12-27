"use client";

import React from "react";

interface ShutterIntroProps {
  shutterDoorRef: React.RefObject<HTMLDivElement | null>;
  fasciaRef: React.RefObject<HTMLDivElement | null>;
  tracksRef: React.RefObject<HTMLDivElement | null>;
  hintRef: React.RefObject<HTMLDivElement | null>;
  skipBtnRef: React.RefObject<HTMLButtonElement | null>;
  onSkip: () => void;
}

/**
 * Realistic boutique rolling shutter storefront intro ("Dokaner Shutter").
 * Clean corrugated shutter slats lift upward on scroll, with the small
 * Fabriklo logo mounted on the top shutter fascia box.
 */
export default function ZipperIntro({
  shutterDoorRef,
  fasciaRef,
  tracksRef,
  hintRef,
  skipBtnRef,
  onSkip,
}: ShutterIntroProps) {
  return (
    <div className="uz-shutter-layer" aria-hidden="true">
      {/* Left & right vertical steel guide channels */}
      <div className="uz-shutter-tracks" ref={tracksRef}>
        <span className="uz-shutter-track uz-shutter-track-l" />
        <span className="uz-shutter-track uz-shutter-track-r" />
      </div>

      {/* Realistic clean corrugated rolling shutter door */}
      <div className="uz-shutter-door" ref={shutterDoorRef}>
        <div className="uz-shutter-slats" />

        {/* Heavy bottom lock rail + lift handles */}
        <div className="uz-shutter-bottom-rail">
          <span className="uz-shutter-handle" />
          <span className="uz-shutter-lock" />
          <span className="uz-shutter-handle" />
        </div>
        <div className="uz-shutter-shadow" />
      </div>

      {/* Top storefront shutter box / fascia with small Fabriklo logo */}
      <div className="uz-shutter-fascia" ref={fasciaRef}>
        <img
          className="uz-fascia-logo"
          src="/brand/fabriklo-shutter-logo.png"
          alt="Fabriklo"
          draggable={false}
        />
      </div>

      {/* Scene 1 hint */}
      <div className="uz-hint" ref={hintRef}>
        <span>Scroll to open store</span>
        <i className="uz-hint-line" />
      </div>

      {/* Accessible skip control */}
      <button
        type="button"
        className="uz-skip"
        ref={skipBtnRef}
        onClick={onSkip}
        aria-label="Skip shutter intro and enter the store"
      >
        Skip to store →
      </button>
    </div>
  );
}
