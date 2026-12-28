"use client";

import { useState } from "react";
import type { CategoryFilter } from "@/lib/catalog";
import { FEATURES } from "@/lib/feature-flags";
import { DEFAULT_CONTENT, type HomepageContent } from "@/lib/content";
import { subscribeNewsletter } from "@/lib/storefront";

interface FooterProps {
  onFilterShop?: (filter: CategoryFilter) => void;
  onToast?: (message: string, boldPrefix?: string) => void;
  content?: HomepageContent["footer"];
}

export function StorySection({
  content = DEFAULT_CONTENT.story,
}: {
  content?: HomepageContent["story"];
} = {}) {
  return (
    <section className="story" id="story">
      <div className="wrap">
        <div className="story-grid">
          <div data-reveal>
            <span className="label">{content.label}</span>
            <h2 className="display">
              {content.heading === DEFAULT_CONTENT.story.heading ? (
                <>
                  It&apos;s <em>you.</em>
                </>
              ) : (
                content.heading
              )}
            </h2>
            <p className="lead">{content.subtext}</p>
          </div>
          <div className="story-mark-card" data-reveal>
            <img
              className="story-mark"
              src={content.image}
              alt={content.imageAlt}
            />
          </div>
        </div>
        <div className="steps">
          {content.steps.map((step, i) => (
            <div className="step" data-reveal key={`${step.title}-${i}`}>
              <div className="n">{String(i + 1).padStart(2, "0")}</div>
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
