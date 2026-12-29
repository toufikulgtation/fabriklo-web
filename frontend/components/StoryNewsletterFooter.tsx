"use client";

import { useEffect, useRef, useState } from "react";
import type { CategoryFilter } from "@/lib/catalog";
import { FEATURES } from "@/lib/feature-flags";
import { DEFAULT_CONTENT, type HomepageContent } from "@/lib/content";
import { subscribeNewsletter } from "@/lib/storefront";

interface FooterProps {
  onFilterShop?: (filter: CategoryFilter) => void;
  onToast?: (message: string, boldPrefix?: string) => void;
  content?: HomepageContent["footer"];
}

const STORY_COLOURS = [
  { name: "Signal Red", hex: "#EF3F37" },
  { name: "Forest Green", hex: "#0A624A" },
  { name: "Midnight Navy", hex: "#2A2870" },
  { name: "Magenta", hex: "#B71E48" },
  { name: "Mint", hex: "#7DC28D" },
] as const;

/* The five cloth pieces of the F mark, redrawn as SVG so each piece can
   fly in and join on scroll. Shapes follow the real brand asset. */
const MARK_PIECES = [
  {
    id: "mint",
    fill: "#7DC28D",
    stitch: "#0A624A",
    points: "108,6 138,18 138,232 24,296 6,274 8,112",
    cx: 74,
    cy: 150,
  },
  {
    id: "red",
    fill: "#EF3F37",
    stitch: "#171544",
    points: "156,26 532,26 538,48 424,186 156,186",
    cx: 348,
    cy: 106,
  },
  {
    id: "navy",
    fill: "#171544",
    stitch: "#7DC28D",
    points: "8,386 138,276 138,476",
    cx: 94,
    cy: 379,
  },
  {
    id: "green",
    fill: "#0A624A",
    stitch: "#7DC28D",
    points: "158,282 478,282 488,304 378,436 158,436",
    cx: 324,
    cy: 359,
  },
  {
    id: "magenta",
    fill: "#B71E48",
    stitch: "#171544",
    points: "8,492 140,566 140,694 22,694 6,676",
    cx: 74,
    cy: 594,
  },
] as const;

function StoryMark() {
  return (
    <svg
      className="story-mark-svg"
      viewBox="0 0 544 700"
      role="img"
      aria-label="Fabriklo stitched F mark — five pieces of cloth joined by one dashed stitch"
    >
      {MARK_PIECES.map((piece, i) => (
        <g
          key={piece.id}
          className={`story-piece story-piece-${piece.id}`}
          style={{ transitionDelay: `${i * 0.14}s` }}
        >
          <polygon
            points={piece.points}
            fill={piece.fill}
            stroke={piece.fill}
            strokeWidth="14"
            strokeLinejoin="round"
          />
          <polygon
            points={piece.points}
            fill="none"
            stroke={piece.stitch}
            strokeWidth="7"
            strokeLinejoin="round"
            strokeDasharray="16 13"
            transform={`translate(${piece.cx} ${piece.cy}) scale(0.8) translate(${-piece.cx} ${-piece.cy})`}
            className="story-piece-stitch"
            style={{ transitionDelay: `${0.55 + i * 0.14}s` }}
          />
        </g>
      ))}
    </svg>
  );
}

export function StorySection({
  content = DEFAULT_CONTENT.story,
}: {
  content?: HomepageContent["story"];
} = {}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setJoined(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            setJoined(true);
            io.disconnect();
          }
        }
      },
      { threshold: 0.22 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const isDefaultImage = content.image === DEFAULT_CONTENT.story.image;

  return (
    <section
      className={`story${joined ? " story-joined" : ""}`}
      id="story"
      ref={sectionRef}
    >
      <div className="story-ring story-ring-a" aria-hidden="true" />
      <div className="story-ring story-ring-b" aria-hidden="true" />
      <div className="wrap">
        <div className="story-grid">
          <div className="story-copy" data-reveal>
            <span className="label">{content.label}</span>
            <h2 className="display">
              {content.heading === DEFAULT_CONTENT.story.heading ? (
                <span className="story-itsyou">
                  {/* the exact "It's you" lettering traced from the real logo */}
                  <img
                    className="story-itsyou-img"
                    src="/brand/fabriklo-its-you.svg"
                    alt="It's you"
                    width={385}
                    height={183}
                  />
                  <svg
                    className="story-you-stitch"
                    viewBox="0 0 300 14"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <line
                      x1="2"
                      y1="7"
                      x2="298"
                      y2="7"
                      stroke="currentColor"
                      strokeWidth="5"
                      strokeDasharray="18 14"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              ) : (
                content.heading
              )}
            </h2>
            <p className="lead">{content.subtext}</p>
            <ul className="story-colours" aria-label="The five Fabriklo colours">
              {STORY_COLOURS.map((colour) => (
                <li key={colour.name}>
                  <span
                    className="story-swatch"
                    style={{ background: colour.hex }}
                    aria-hidden="true"
                  />
                  {colour.name}
                </li>
              ))}
            </ul>
            <p className="story-tagline">
              Not for everyone. <strong>Always for you.</strong>
            </p>
          </div>
          <div className="story-mark-card" data-reveal>
            {isDefaultImage ? (
              <StoryMark />
            ) : (
              <img
                className="story-mark"
                src={content.image}
                alt={content.imageAlt}
              />
            )}
            <p className="story-mark-caption">
              Five pieces. <span>One stitch.</span>
            </p>
          </div>
        </div>
        <div className="steps">
          {content.steps.map((step, i) => (
            <div
              className={`step step-${i + 1}`}
              data-reveal
              key={`${step.title}-${i}`}
              style={{ transitionDelay: `${i * 0.12}s` }}
            >
              <div className="step-top">
                <div className="n">{String(i + 1).padStart(2, "0")}</div>
                <span className="step-dash" aria-hidden="true" />
              </div>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function NewsletterSection({
  onToast,
  content = DEFAULT_CONTENT.newsletter,
}: {
  onToast: (message: string, boldPrefix?: string) => void;
  content?: HomepageContent["newsletter"];
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
      onToast("Please enter a valid email address");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await subscribeNewsletter(v); // success only on 2xx
      setEmail("");
      onToast(content.successText, content.successTitle);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Could not join the list. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="news">
      <div className="wrap" data-reveal>
        <span className="label" style={{ color: "var(--green)" }}>
          {content.label}
        </span>
        <h2 className="display" style={{ marginTop: "16px" }}>
          {content.heading === DEFAULT_CONTENT.newsletter.heading ? (
            <>
              The next drop
              <br />
              has <em>your name</em> on it
            </>
          ) : (
            content.heading
          )}
        </h2>
        <p>{content.subtext}</p>
        <form className="news-form" id="newsForm" onSubmit={handleSubmit}>
          <input
            type="email"
            id="newsEmail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={content.placeholder}
            aria-label="Email address"
            required
          />
          <button type="submit" disabled={busy} aria-busy={busy}>{busy ? "Joining…" : content.buttonText}</button>
        </form>
      </div>
    </section>
  );
}

export function Footer({
  onFilterShop,
  content = DEFAULT_CONTENT.footer,
}: FooterProps = {}) {
  return (
    <footer>
      <div className="wrap">
        <div className="foot-grid">
          <div>
            <img
              className="foot-logo"
              src={content.logo}
              alt={content.logoAlt}
            />
            <p>{content.tagline}</p>
          </div>
          <div>
            <h4>{content.shopHeading}</h4>
            <ul>
              {(content.shopLinks ??
                (["Tops", "Layers", "Bottoms", "Accessories"] as const).map(
                  (cat) => ({ label: cat, href: `/shop?cat=${cat}` })
                )
              ).map((l) => {
                const cat = l.href.match(/[?&]cat=([^&]+)/)?.[1];
                const filter = cat
                  ? (decodeURIComponent(cat) as CategoryFilter)
                  : null;
                return (
                  <li key={`${l.href}-${l.label}`}>
                    {onFilterShop && filter ? (
                      <button onClick={() => onFilterShop(filter)}>
                        {l.label}
                      </button>
                    ) : (
                      <a href={l.href}>{l.label}</a>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <h4>{content.exploreHeading}</h4>
            <ul>
              {content.exploreLinks ? (
                content.exploreLinks
                  .filter(
                    (l) => FEATURES.shopTheLook || l.href !== "/#look"
                  )
                  .map((l) => (
                    <li key={`${l.href}-${l.label}`}>
                      <a href={l.href}>{l.label}</a>
                    </li>
                  ))
              ) : (
                <>
              <li>
                <a href="/#rail">The Rail</a>
              </li>
              {FEATURES.shopTheLook && (
                <li>
                  <a href="/#look">Shop the Look</a>
                </li>
              )}
              <li>
                <a href="/lookbook">Lookbook</a>
              </li>
              <li>
                <a href="/about">Our Story</a>
              </li>
              <li>
                <a href="/blog">Blog</a>
              </li>
                </>
              )}
            </ul>
          </div>
          <div>
            <h4>{content.helpHeading}</h4>
            <ul>
              {(content.helpLinks
                ? content.helpLinks.map(
                    (l) => [l.label, l.href] as [string, string]
                  )
                : ([
                    ["Size Guide", "/size-guide"],
                    ["Delivery", "/delivery"],
                    ["Returns", "/returns"],
                    ["FAQ", "/faq"],
                    ["Contact", "/contact"],
                    ["Privacy Policy", "/privacy"],
                    ["Terms & Conditions", "/terms"],
                  ] as [string, string][])
              ).map(([label, href]) => (
                <li key={href}>
                  <a href={href}>{label}</a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="foot-bottom">
          <span>{content.copyright}</span>
          <span>
            <a href="/privacy">Privacy Policy</a>
            {" · "}
            <a href="/terms">Terms &amp; Conditions</a>
          </span>
        </div>
      </div>
    </footer>
  );
}
