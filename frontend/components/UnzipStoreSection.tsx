"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Product, Size } from "@/lib/catalog";
import ZipperIntro from "./ZipperIntro";
import StoreRoom from "./StoreRoom";
import QuickView from "./QuickView";

gsap.registerPlugin(ScrollTrigger);

interface UnzipStoreSectionProps {
  onAddWithBagDrop: (opts: {
    id: string;
    size: Size;
    qty?: number;
    sourceEl: Element | null;
    button: HTMLElement | null;
    labelEl: HTMLElement | null;
  }) => Promise<boolean>;
  onToast: (message: string, boldPrefix?: string) => void;
}

export default function UnzipStoreSection({
  onAddWithBagDrop,
  onToast,
}: UnzipStoreSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const storeLayerRef = useRef<HTMLDivElement | null>(null);
  const shutterDoorRef = useRef<HTMLDivElement | null>(null);
  const fasciaRef = useRef<HTMLDivElement | null>(null);
  const tracksRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);
  const skipBtnRef = useRef<HTMLButtonElement | null>(null);
  const stRef = useRef<ScrollTrigger | null>(null);

  const [enteredRoom, setEnteredRoom] = useState(false);
  const [quickProduct, setQuickProduct] = useState<Product | null>(null);
  const enterTimeRef = useRef(0);
  const visitedRoomRef = useRef(false);
  const explicitExitRef = useRef(false);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const storeLayer = storeLayerRef.current;
    const shutterDoor = shutterDoorRef.current;
    const fascia = fasciaRef.current;
    const tracks = tracksRef.current;
    const hint = hintRef.current;
    const skipBtn = skipBtnRef.current;

    if (
      !section ||
      !stage ||
      !storeLayer ||
      !shutterDoor ||
      !fascia ||
      !tracks ||
      !hint ||
      !skipBtn
    ) {
      return;
    }

    const mm = gsap.matchMedia();

    // Reduced motion: skip shutter & enter 3D room directly
    mm.add("(prefers-reduced-motion: reduce)", () => {
      section.classList.add("uz-reduced");
      gsap.set(storeLayer, { scale: 1, opacity: 1 });
      setEnteredRoom(true);
      return () => {
        section.classList.remove("uz-reduced");
      };
    });

    // Motion enabled: desktop vs mobile pin distance
    mm.add(
      {
        isDesktop: "(min-width: 768px) and (prefers-reduced-motion: no-preference)",
        isMobile: "(max-width: 767px) and (prefers-reduced-motion: no-preference)",
      },
      (context) => {
        const { isMobile } = context.conditions as {
          isDesktop: boolean;
          isMobile: boolean;
        };

        // Generous dwell plateau (0.58 -> 1.0) so fast scrolls don't blow past the 3D room
        const pinDistance = isMobile ? "+=180%" : "+=270%";

        gsap.set(shutterDoor, { yPercent: 0, opacity: 1 });
        gsap.set(fascia, { yPercent: 0, opacity: 1 });
        gsap.set(tracks, { scale: 1, opacity: 1 });
        gsap.set(storeLayer, { scale: 0.96, opacity: 0 });
        gsap.set(hint, { opacity: 1, y: 0 });
        gsap.set(skipBtn, { opacity: 1, pointerEvents: "auto" });

        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: stage,
            start: "top top",
            end: pinDistance,
            pin: true,
            scrub: 0.85,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onEnter: () => {
              enterTimeRef.current = performance.now();
            },
            onUpdate: (self) => {
              const inside = self.progress >= 0.58;
              if (inside) visitedRoomRef.current = true;
              setEnteredRoom((prev) => (prev === inside ? prev : inside));
            },
            onLeave: (self) => {
              // Anti-skip: if a fast scroll blew past the entire pin in < 450ms
              // before the user ever entered the room, smoothly land them inside it.
              const elapsed = performance.now() - enterTimeRef.current;
              if (
                !explicitExitRef.current &&
                !visitedRoomRef.current &&
                elapsed < 450
              ) {
                visitedRoomRef.current = true;
                const targetY = self.start + (self.end - self.start) * 0.72;
                window.scrollTo({ top: targetY, behavior: "smooth" });
              }
            },
            onRefresh: (self) => {
              stRef.current = self;
            },
          },
        });

        stRef.current = tl.scrollTrigger ?? null;

        // Fade out "Scroll to open store" hint
        tl.to(hint, { opacity: 0, y: 12, duration: 0.08 }, 0);

        // Scene 2 (0 -> 0.42): Rolling shutter lifts upward, revealing the 3D room from floor up
        tl.to(
          shutterDoor,
          {
            yPercent: -102,
            duration: 0.42,
            ease: "power1.inOut",
          },
          0
        ).to(
          storeLayer,
          {
            scale: 0.98,
            opacity: 0.95,
            duration: 0.42,
          },
          0
        );

        // Scene 3 (0.42 -> 0.58): Fascia & side tracks step out as camera enters the boutique
        tl.to(
          fascia,
          {
            yPercent: -110,
            opacity: 0,
            duration: 0.16,
            ease: "power2.in",
          },
          0.42
        )
          .to(
            tracks,
            {
              scale: 1.08,
              opacity: 0,
              duration: 0.16,
              ease: "power2.in",
            },
            0.42
          )
          .to(
            storeLayer,
            {
              scale: 1,
              opacity: 1,
              duration: 0.16,
              ease: "power2.out",
            },
            0.42
          )
          .to(
            skipBtn,
            {
              opacity: 0,
              pointerEvents: "none",
              duration: 0.1,
            },
            0.44
          );

        return () => {
          stRef.current = null;
        };
      }
    );

    return () => {
      mm.revert();
    };
  }, []);

  const handleSkip = useCallback(() => {
    const st = stRef.current;
    if (st) {
      visitedRoomRef.current = true;
      window.scrollTo({
        top: st.start + (st.end - st.start) * 0.72,
        behavior: "smooth",
      });
    } else if (stageRef.current) {
      stageRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, []);

  const handleExitToPage = useCallback((dir: "up" | "down") => {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    const st = stRef.current;
    if (dir === "up") {
      if (st) {
        window.scrollTo({ top: st.start, behavior: "smooth" });
      }
      return;
    }
    explicitExitRef.current = true;
    if (st) {
      window.scrollTo({ top: st.end + 120, behavior: "smooth" });
    } else {
      document.getElementById("rail")?.scrollIntoView({ behavior: "smooth" });
    }
  }, []);

  return (
    <section
      className="uz-section"
      id="unzip-store"
      ref={sectionRef}
      aria-label="Open the shutter into the Fabriklo 3D boutique"
    >
      <div className="uz-stage" ref={stageRef}>
        <div
          className={`uz-store-layer${enteredRoom ? " is-active" : ""}`}
          ref={storeLayerRef}
        >
          <StoreRoom
            isActive={enteredRoom && !quickProduct}
            onSelectProduct={(p) => setQuickProduct(p)}
            onExitToPage={handleExitToPage}
          />
        </div>

        {/* Boutique Rolling Shutter */}
        <ZipperIntro
          shutterDoorRef={shutterDoorRef}
          fasciaRef={fasciaRef}
          tracksRef={tracksRef}
          hintRef={hintRef}
          skipBtnRef={skipBtnRef}
          onSkip={handleSkip}
        />
      </div>

      <QuickView
        product={quickProduct}
        onClose={() => setQuickProduct(null)}
        onAddToCart={onAddWithBagDrop}
        onToast={onToast}
      />
    </section>
  );
}
