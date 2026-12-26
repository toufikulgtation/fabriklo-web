"use client";

import { useState } from "react";
import type { CategoryFilter } from "@/lib/catalog";

interface FooterProps {
  onFilterShop: (filter: CategoryFilter) => void;
  onToast: (message: string, boldPrefix?: string) => void;
}

export function StorySection() {
  return (
    <section className="story" id="story">
      <div className="wrap">
        <div className="story-grid">
          <div data-reveal>
            <span className="label">06 — Our Story</span>
            <h2 className="display">
              Stitched
              <br />
              <span className="outline">to be</span>
              <br />
              <em>you.</em>
            </h2>
            <p className="lead">
              Look closely at our mark: five pieces of cloth, held together by a
              single dashed stitch. That is the whole idea of Fabriklo —
              different colours, different people, one thread running through
              all of it. Not for everyone. Always for you.
            </p>
          </div>
          <div className="story-mark-card" data-reveal>
            <img
              className="story-mark"
              src="/images/fabriklo-asset-091867.png"
              alt="Fabriklo stitched F mark"
            />
          </div>
        </div>
        <div className="steps">
          <div className="step" data-reveal>
            <div className="n">01</div>
            <h3>Cut</h3>
            <p>
              Every piece starts as a bold block of colour — navy, red, green,
              magenta, mint. No noise, no filler.
            </p>
          </div>
          <div className="step" data-reveal>
            <div className="n">02</div>
            <h3>Stitch</h3>
            <p>
              The dashed stitch is our signature. You will find it on seams,
              pockets and hems across the drop.
            </p>
          </div>
          <div className="step" data-reveal>
            <div className="n">03</div>
            <h3>Wear</h3>
            <p>
              Then it becomes yours. Mix the colours your way — the outfit is
              finished by the person wearing it.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function NewsletterSection({
  onToast,
}: {
  onToast: (message: string, boldPrefix?: string) => void;
}) {
  const [email, setEmail] = useState("");

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
      onToast("Please enter a valid email address");
      return;
    }
    setEmail("");
    onToast("First drop, first dibs.", "You're on the list.");
  };

  return (
    <section className="news">
      <div className="wrap" data-reveal>
        <span className="label" style={{ color: "var(--green)" }}>
          First to know
        </span>
        <h2 className="display" style={{ marginTop: "16px" }}>
          The next drop
          <br />
          has <em>your name</em> on it
        </h2>
        <p>
          Join the list for early access to new colours, restocks and
          members-only pieces.
        </p>
        <form className="news-form" id="newsForm" onSubmit={handleSubmit}>
          <input
            type="email"
            id="newsEmail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="your@email.com"
            aria-label="Email address"
            required
          />
          <button type="submit">Join the List</button>
        </form>
      </div>
    </section>
  );
}

export function Footer({ onFilterShop, onToast }: FooterProps) {
  return (
    <footer>
      <div className="wrap">
        <div className="foot-grid">
          <div>
            <img
              className="foot-logo"
              src="/images/fabriklo-asset-1ea5c3.png"
              alt="Fabriklo — It's you"
            />
            <p>
              Not for everyone. Always for you. A GTATION in-house clothing
              label.
            </p>
          </div>
          <div>
            <h4>Shop</h4>
            <ul>
              {(["Tops", "Layers", "Bottoms", "Accessories"] as const).map(
                (cat) => (
                  <li key={cat}>
                    <button onClick={() => onFilterShop(cat)}>{cat}</button>
                  </li>
                )
              )}
            </ul>
          </div>
          <div>
            <h4>Explore</h4>
            <ul>
              <li>
                <a href="#rail">The Rail</a>
              </li>
              <li>
                <a href="#look">Shop the Look</a>
              </li>
              <li>
                <a href="#lookbook">Lookbook</a>
              </li>
              <li>
                <a href="#story">Our Story</a>
              </li>
            </ul>
          </div>
          <div>
            <h4>Help</h4>
            <ul>
              {["Size guide", "Delivery", "Returns", "Contact"].map((item) => (
                <li key={item}>
                  <button
                    onClick={() =>
                      onToast(`${item} page arrives with the live store`)
                    }
                  >
                    {item === "Size guide" ? "Size Guide" : item}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="foot-bottom">
          <span>© 2026 Fabriklo · GTATION</span>
          <span>
            Demo concept — products &amp; prices are placeholders for design
            review.
          </span>
        </div>
      </div>
    </footer>
  );
}
