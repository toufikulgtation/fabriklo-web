"use client";

/**
 * Homepage content client.
 *
 * GET {NEXT_PUBLIC_API_URL}/api/content -> { heroSlides, content }
 *
 * Every field is optional on the wire: anything missing, malformed, or
 * unreachable falls back to the current hardcoded homepage copy below,
 * so the homepage renders identically with the backend off. Field
 * aliases are accepted (e.g. image/img/imageUrl, order/sortOrder,
 * active/isActive) so admin/backend naming can evolve without breaking
 * the storefront.
 */

import { useEffect, useState } from "react";
import { CATS, LOOKBOOK_ITEMS, ORBIT, PRODUCTS } from "./catalog";
import { API_URL, apiUrl } from "./api";

export interface HeroSlide {
  /** Slide id (stable key). */
  id: string;
  /** Catalog product id when the slide maps to a known product. */
  productId?: string;
  title: string;
  /** Big orbit word; derived from title when omitted. */
  short: string;
  tagline?: string;
  ctaText?: string;
  ctaUrl?: string;
  image: string;
  price?: number;
  order: number;
  active: boolean;
}

export interface ContentSection {
  label: string;
  heading: string;
  subtext: string;
}

export interface StoryStep {
  title: string;
  body: string;
}

export interface FooterLink {
  label: string;
  href: string;
}

export interface CategoryItem {
  name: string;
  note: string;
  img: string;
  /** Shop filter the door opens ("Tops" | "Layers" | "Bottoms" | "All" | ...). */
  filter: string;
  href?: string;
}

export interface LookbookItem {
  img: string;
  cap: string;
  caption?: string;
  tile?: boolean;
  href?: string;
}

export interface HomepageContent {
  heroTagline: string;
  heroKicker: string;
  heroMetaLabel: string;
  heroMetaText: string;
  marqueeItems: string[];
  categories: ContentSection & { items: CategoryItem[] };
  lookbook: ContentSection & {
    items: LookbookItem[];
    ghost: string;
    endText: string;
  };
  story: ContentSection & { steps: StoryStep[]; image: string; imageAlt: string };
  newsletter: ContentSection & {
    buttonText: string;
    placeholder: string;
    successTitle: string;
    successText: string;
  };
  footer: {
    tagline: string;
    copyright: string;
    logo: string;
    logoAlt: string;
    shopHeading: string;
    exploreHeading: string;
    helpHeading: string;
    shopLinks: FooterLink[] | null;
    exploreLinks: FooterLink[] | null;
    helpLinks: FooterLink[] | null;
  };
}

export interface HomepageData {
  heroSlides: HeroSlide[];
  content: HomepageContent;
}

export const DEFAULT_HERO_TAGLINE = "We are not for all, but we are for you.";

export const DEFAULT_HERO_SLIDES: HeroSlide[] = ORBIT.map((p, i) => ({
  id: p.id,
  productId: p.id,
  title: p.name,
  short: p.short,
  tagline: p.desc,
  ctaText: "Add to Bag",
  ctaUrl: `/products/${p.id}`,
  image: p.img,
  price: p.price,
  order: i,
  active: true,
}));

export const DEFAULT_CONTENT: HomepageContent = {
  heroTagline: DEFAULT_HERO_TAGLINE,
  heroKicker: "New Season · Drop 01 — Stitched in colour",
  heroMetaLabel: "The Orbit Edit",
  heroMetaText:
    "Six pieces, one ring. Spin the collection, stop on the one that feels like you — then make it yours.",
  marqueeItems: [
    "Not for everyone",
    "Always for you",
    "It's you",
    "Stitched in colour",
  ],
  categories: {
    label: "03 — Categories",
    heading: "Pick your colour",
    subtext:
      "Four moods, one stitch. Hover a door to peek inside — tap it and the shop opens already filtered for you.",
    items: CATS.map((c) => ({ name: c.name, note: c.note, img: c.img, filter: c.filter })),
  },
  lookbook: {
    label: "04 — Lookbook",
    heading: "On the street",
    subtext:
      "Drag sideways — it glides. This is how the drop lives outside the studio.",
    items: LOOKBOOK_ITEMS.map((it) => ({ img: it.img, cap: it.cap, tile: it.tile })),
    ghost: "STREET",
    endText: "Your street next",
  },
  story: {
    label: "06 — Our Story",
    heading: "It's you.",
    subtext:
      "Look closely at our mark: five pieces of cloth, held together by a single dashed stitch. That is the whole idea of Fabriklo — different colours, different people, one thread running through all of it. Not for everyone. Always for you.",
    steps: [
      {
        title: "Cut",
        body: "Every piece starts as a bold block of colour — navy, red, green, magenta, mint. No noise, no filler.",
      },
      {
        title: "Stitch",
        body: "The dashed stitch is our signature. You will find it on seams, pockets and hems across the drop.",
      },
      {
        title: "Wear",
        body: "Then it becomes yours. Mix the colours your way — the outfit is finished by the person wearing it.",
      },
    ],
    image: "/images/fabriklo-asset-091867.png",
    imageAlt: "Fabriklo stitched F mark",
  },
  newsletter: {
    label: "First to know",
    heading: "The next drop has your name on it",
    subtext:
      "Join the list for early access to new colours, restocks and members-only pieces.",
    buttonText: "Join the List",
    placeholder: "your@email.com",
    successTitle: "You're on the list.",
    successText: "First drop, first dibs.",
  },
  footer: {
    tagline: "Not for everyone. Always for you.",
    copyright: "© 2026 Fabriklo",
    logo: "/images/fabriklo-asset-1ea5c3.png",
    logoAlt: "Fabriklo — It's you",
    shopHeading: "Shop",
    exploreHeading: "Explore",
    helpHeading: "Help",
    shopLinks: null,
    exploreLinks: null,
    helpLinks: null,
  },
};

export const DEFAULT_HOMEPAGE_DATA: HomepageData = {
  heroSlides: DEFAULT_HERO_SLIDES,
  content: DEFAULT_CONTENT,
};

/* ---------- wire normalisation helpers ---------- */

type Raw = Record<string, unknown>;

const isRecord = (v: unknown): v is Raw =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function pick(obj: Raw | undefined, keys: string[]): unknown {
  if (!obj) return undefined;
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  return undefined;
}

function pickStr(obj: Raw | undefined, keys: string[]): string | undefined {
  return str(pick(obj, keys));
}

function resolveImage(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  // Backend-uploaded assets are relative to the API origin; bundled
  // storefront assets (/images, /brand) stay on the frontend origin.
  if (/^\/?(uploads|media|storage)\//i.test(raw)) {
    return API_URL ? `${API_URL}/${raw.replace(/^\/+/, "")}` : `/${raw.replace(/^\/+/, "")}`;
  }
  return raw.startsWith("/") ? raw : `/${raw}`;
}

function normalizeSlide(raw: unknown, index: number): HeroSlide | null {
  if (!isRecord(raw)) return null;
  const product = isRecord(raw.product) ? raw.product : undefined;
  const rawProductId =
    pickStr(raw, ["productId", "product_id"]) ??
    pickStr(product, ["id", "_id", "slug"]);
  const slideId = pickStr(raw, ["id", "_id"]) ?? rawProductId ?? `slide-${index}`;
  const known = PRODUCTS.find(
    (p) => p.id === rawProductId || p.id === slideId
  );
  const images = pick(raw, ["images"]) ?? pick(product, ["images"]);
  const image = resolveImage(
    pickStr(raw, ["image", "imageUrl", "img", "productImage", "cover"]) ??
      pickStr(product, ["image", "imageUrl", "img", "cover"]) ??
      (Array.isArray(images) ? str(images[0]) : undefined) ??
      known?.img
  );
  if (!image) return null;
  const title =
    pickStr(raw, ["title", "name", "heading"]) ??
    pickStr(product, ["name", "title"]) ??
    known?.name ??
    "Fabriklo";
  const orderRaw = pick(raw, ["order", "sortOrder", "position", "sort"]);
  const activeRaw = pick(raw, ["active", "isActive", "enabled", "published"]);
  const priceRaw = pick(raw, ["price"]) ?? pick(product, ["price"]);
  return {
    id: slideId,
    productId: known?.id,
    title,
    short:
      pickStr(raw, ["short", "shortName"]) ??
      known?.short ??
      title.replace(/[^a-z0-9 ]/gi, "").trim().toUpperCase().slice(0, 14),
    tagline:
      pickStr(raw, ["tagline", "subtitle", "description", "desc", "subtext"]) ??
      known?.desc,
    ctaText: pickStr(raw, ["ctaText", "ctaLabel", "buttonText", "cta"]),
    ctaUrl:
      pickStr(raw, ["ctaHref", "ctaUrl", "ctaLink", "link", "href", "url"]) ??
      (known ? `/products/${known.id}` : undefined),
    image,
    price:
      typeof priceRaw === "number" && Number.isFinite(priceRaw)
        ? priceRaw
        : known?.price,
    order: typeof orderRaw === "number" ? orderRaw : index,
    active: activeRaw === undefined ? true : Boolean(activeRaw),
  };
}

function section(
  raw: Raw | undefined,
  flat: Raw,
  flatKeys: { label: string[]; heading: string[]; subtext: string[] },
  fallback: ContentSection
): ContentSection {
  // Backend canonical headings split title/titleAccent
  // (e.g. "Pick your" + "colour"); join them for display.
  const title = pickStr(raw, ["heading", "title", "headline"]);
  const accent = pickStr(raw, ["titleAccent", "accent"]);
  const heading =
    title && accent && !title.endsWith(accent) ? `${title} ${accent}` : title;
  return {
    label:
      pickStr(raw, ["label", "kicker", "eyebrow"]) ??
      pickStr(flat, flatKeys.label) ??
      fallback.label,
    heading: heading ?? pickStr(flat, flatKeys.heading) ?? fallback.heading,
    subtext:
      pickStr(raw, ["subtext", "subtitle", "intro", "body", "text", "description"]) ??
      pickStr(flat, flatKeys.subtext) ??
      fallback.subtext,
  };
}

function linkList(v: unknown): FooterLink[] | null {
  if (!Array.isArray(v)) return null;
  const links = v
    .map((item): FooterLink | null => {
      if (!isRecord(item)) return null;
      const label = pickStr(item, ["label", "title", "name", "text"]);
      const href = pickStr(item, ["href", "url", "link", "path"]);
      return label && href ? { label, href } : null;
    })
    .filter((l): l is FooterLink => l !== null);
  return links.length ? links : null;
}

/** Canonical category item {name,note,img,filter}; admin alias shape
 *  {title,subtitle,image,href} is also accepted. */
function categoryItems(v: unknown): CategoryItem[] {
  if (!Array.isArray(v)) return DEFAULT_CONTENT.categories.items;
  const items = v
    .map((item): CategoryItem | null => {
      if (!isRecord(item)) return null;
      const name = pickStr(item, ["name", "title"]);
      if (!name) return null;
      const href = pickStr(item, ["href", "link", "url"]);
      const cat = href?.match(/[?&]cat=([^&]+)/)?.[1];
      return {
        name,
        note: pickStr(item, ["note", "subtitle", "caption"]) ?? "",
        img: resolveImage(pickStr(item, ["img", "image", "imageUrl"])) ?? "",
        filter:
          pickStr(item, ["filter"]) ??
          (cat ? decodeURIComponent(cat) : "All"),
        href,
      };
    })
    .filter((i): i is CategoryItem => i !== null);
  return items.length ? items : DEFAULT_CONTENT.categories.items;
}

/** Canonical lookbook item {img,cap,caption,tile}; admin alias shape
 *  {title,subtitle,image,href} is also accepted. */
function lookbookItems(v: unknown): LookbookItem[] {
  if (!Array.isArray(v)) return DEFAULT_CONTENT.lookbook.items;
  const items = v
    .map((item): LookbookItem | null => {
      if (!isRecord(item)) return null;
      const img = resolveImage(pickStr(item, ["img", "image", "imageUrl"]));
      if (!img) return null;
      return {
        img,
        cap: pickStr(item, ["cap", "title", "name"]) ?? "",
        caption: pickStr(item, ["caption", "subtitle"]),
        tile: item.tile === true,
        href: pickStr(item, ["href", "link", "url"]),
      };
    })
    .filter((i): i is LookbookItem => i !== null);
  return items.length ? items : DEFAULT_CONTENT.lookbook.items;
}

function normalizeContent(rawContent: unknown): HomepageContent {
  // Accept an object, or a [{key, value}] settings list.
  let flat: Raw = {};
  if (isRecord(rawContent)) flat = rawContent;
  else if (Array.isArray(rawContent)) {
    for (const item of rawContent) {
      if (isRecord(item) && typeof item.key === "string") {
        flat[item.key] = item.value;
      }
    }
  }
  const nested = (key: string): Raw | undefined =>
    isRecord(flat[key]) ? (flat[key] as Raw) : undefined;
  const hero = nested("hero");
  const marquee = nested("marquee");
  const storyRaw = nested("story");
  const newsletterRaw = nested("newsletter");
  const footerRaw = nested("footer");

  const marqueeRaw =
    pick(marquee, ["items", "words", "text"]) ??
    pick(flat, ["marqueeItems", "marqueeText", "marquee"]);
  let marqueeItems = DEFAULT_CONTENT.marqueeItems;
  if (Array.isArray(marqueeRaw)) {
    const items = marqueeRaw
      .map((x) => str(x) ?? (isRecord(x) ? pickStr(x, ["text", "label", "title"]) : undefined))
      .filter((s): s is string => Boolean(s));
    if (items.length) marqueeItems = items;
  } else if (typeof marqueeRaw === "string" && marqueeRaw.trim()) {
    const items = marqueeRaw
      .split(/[•|\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length) marqueeItems = items;
  }

  const storyBase = section(
    storyRaw,
    flat,
    {
      label: ["storyLabel"],
      heading: ["storyHeading", "storyTitle"],
      subtext: ["storyBody", "storyText", "storySubtext"],
    },
    DEFAULT_CONTENT.story
  );
  const rawSteps = pick(storyRaw, ["steps"]) ?? pick(flat, ["storySteps"]);
  const steps = Array.isArray(rawSteps)
    ? rawSteps
        .map((s): StoryStep | null => {
          if (!isRecord(s)) return null;
          const title = pickStr(s, ["title", "heading", "name"]);
          const body = pickStr(s, ["body", "text", "description"]);
          return title && body ? { title, body } : null;
        })
        .filter((s): s is StoryStep => s !== null)
    : [];

  const newsletterBase = section(
    newsletterRaw,
    flat,
    {
      label: ["newsletterLabel"],
      heading: ["newsletterHeading", "newsletterTitle"],
      subtext: ["newsletterBody", "newsletterText", "newsletterSubtext"],
    },
    DEFAULT_CONTENT.newsletter
  );

  const categoriesRaw = nested("categories");
  const lookbookRaw = nested("lookbook");
  // Footer canonical columns [{heading,links}]; match Shop/Explore/Help
  // by heading first (renamed headings fall back to position).
  const footerColumns = Array.isArray(footerRaw?.columns)
    ? footerRaw.columns.filter(isRecord)
    : [];
  const footerColumn = (name: string, index: number): Raw | undefined =>
    footerColumns.find(
      (c) => pickStr(c, ["heading", "title"])?.toLowerCase() === name,
    ) ?? footerColumns[index];
  const shopColumn = footerColumn("shop", 0);
  const exploreColumn = footerColumn("explore", 1);
  const helpColumn = footerColumn("help", 2);
  // Hero canonical copy splits tagline/taglineAccent and
  // eyebrow/eyebrowSub; join for display.
  const heroTitle = pickStr(hero, ["tagline", "title", "heading"]);
  const heroAccent = pickStr(hero, ["taglineAccent", "titleAccent"]);
  const eyebrow = pickStr(hero, ["kicker", "label", "eyebrow"]);
  const eyebrowSub = pickStr(hero, ["eyebrowSub"]);

  return {
    heroTagline:
      (heroTitle && heroAccent && !heroTitle.endsWith(heroAccent)
        ? `${heroTitle} ${heroAccent}`
        : heroTitle) ??
      pickStr(flat, ["heroTagline", "tagline"]) ??
      DEFAULT_CONTENT.heroTagline,
    heroKicker:
      (eyebrow && eyebrowSub && !eyebrow.includes(eyebrowSub)
        ? `${eyebrow} — ${eyebrowSub}`
        : eyebrow) ??
      pickStr(flat, ["heroKicker", "heroLabel"]) ??
      DEFAULT_CONTENT.heroKicker,
    heroMetaLabel:
      pickStr(hero, ["metaLabel"]) ??
      pickStr(flat, ["heroMetaLabel"]) ??
      DEFAULT_CONTENT.heroMetaLabel,
    heroMetaText:
      pickStr(hero, ["metaText", "meta", "subtext"]) ??
      pickStr(flat, ["heroMetaText"]) ??
      DEFAULT_CONTENT.heroMetaText,
    marqueeItems,
    categories: {
      ...section(
        categoriesRaw,
        flat,
        {
          label: ["categoriesLabel"],
          heading: ["categoriesHeading", "categoriesTitle"],
          subtext: ["categoriesSubtext", "categoriesBody"],
        },
        DEFAULT_CONTENT.categories
      ),
      items: categoryItems(pick(categoriesRaw, ["items"])),
    },
    lookbook: {
      ...section(
        lookbookRaw,
        flat,
        {
          label: ["lookbookLabel"],
          heading: ["lookbookHeading", "lookbookTitle"],
          subtext: ["lookbookSubtext", "lookbookBody"],
        },
        DEFAULT_CONTENT.lookbook
      ),
      items: lookbookItems(pick(lookbookRaw, ["items"])),
      ghost: pickStr(lookbookRaw, ["ghost"]) ?? DEFAULT_CONTENT.lookbook.ghost,
      endText:
        pickStr(lookbookRaw, ["endText"]) ?? DEFAULT_CONTENT.lookbook.endText,
    },
    story: {
      ...storyBase,
      steps: steps.length ? steps : DEFAULT_CONTENT.story.steps,
      image:
        resolveImage(pickStr(storyRaw, ["image", "img"])) ??
        DEFAULT_CONTENT.story.image,
      imageAlt:
        pickStr(storyRaw, ["imageAlt", "alt"]) ?? DEFAULT_CONTENT.story.imageAlt,
    },
    newsletter: {
      ...newsletterBase,
      buttonText:
        pickStr(newsletterRaw, ["buttonLabel", "buttonText", "ctaText", "cta"]) ??
        pickStr(flat, ["newsletterButtonText"]) ??
        DEFAULT_CONTENT.newsletter.buttonText,
      placeholder:
        pickStr(newsletterRaw, ["placeholder"]) ??
        pickStr(flat, ["newsletterPlaceholder"]) ??
        DEFAULT_CONTENT.newsletter.placeholder,
      successTitle:
        pickStr(newsletterRaw, ["successTitle"]) ??
        DEFAULT_CONTENT.newsletter.successTitle,
      successText:
        pickStr(newsletterRaw, ["successText"]) ??
        DEFAULT_CONTENT.newsletter.successText,
    },
    footer: {
      tagline:
        pickStr(footerRaw, ["tagline", "text", "body"]) ??
        pickStr(flat, ["footerTagline", "footerText"]) ??
        DEFAULT_CONTENT.footer.tagline,
      copyright:
        pickStr(footerRaw, ["bottomText", "copyright"]) ??
        pickStr(flat, ["footerCopyright"]) ??
        DEFAULT_CONTENT.footer.copyright,
      logo:
        resolveImage(pickStr(footerRaw, ["logo"])) ?? DEFAULT_CONTENT.footer.logo,
      logoAlt:
        pickStr(footerRaw, ["logoAlt", "alt"]) ?? DEFAULT_CONTENT.footer.logoAlt,
      shopHeading:
        pickStr(shopColumn, ["heading", "title"]) ?? DEFAULT_CONTENT.footer.shopHeading,
      exploreHeading:
        pickStr(exploreColumn, ["heading", "title"]) ??
        DEFAULT_CONTENT.footer.exploreHeading,
      helpHeading:
        pickStr(helpColumn, ["heading", "title"]) ?? DEFAULT_CONTENT.footer.helpHeading,
      shopLinks:
        linkList(pick(shopColumn, ["links"])) ??
        linkList(pick(footerRaw, ["shopLinks", "shop"])),
      exploreLinks:
        linkList(pick(exploreColumn, ["links"])) ??
        linkList(pick(footerRaw, ["exploreLinks", "explore"])) ??
        linkList(pick(flat, ["footerExploreLinks"])),
      helpLinks:
        linkList(pick(helpColumn, ["links"])) ??
        linkList(pick(footerRaw, ["helpLinks", "help"])) ??
        linkList(pick(flat, ["footerHelpLinks"])),
    },
  };
}

export function normalizeHomepageData(payload: unknown): HomepageData {
  const root = isRecord(payload) ? payload : {};
  const data = isRecord(root.data) ? root.data : root;
  const rawSlides =
    pick(data, ["heroSlides", "slides", "hero"]) ??
    pick(root, ["heroSlides", "slides"]);
  const slides = Array.isArray(rawSlides)
    ? rawSlides
        .map(normalizeSlide)
        .filter((s): s is HeroSlide => s !== null && s.active)
        .sort((a, b) => a.order - b.order)
    : [];
  return {
    heroSlides: slides.length ? slides : DEFAULT_HERO_SLIDES,
    content: normalizeContent(pick(data, ["content", "sections", "settings"])),
  };
}

/** GET /api/content with full hardcoded fallback. Never throws. */
export async function fetchHomepageContent(
  signal?: AbortSignal
): Promise<HomepageData> {
  try {
    const timeout = AbortSignal.timeout(5000);
    const res = await fetch(apiUrl("/api/content"), {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return DEFAULT_HOMEPAGE_DATA;
    return normalizeHomepageData(await res.json().catch(() => null));
  } catch {
    return DEFAULT_HOMEPAGE_DATA;
  }
}

let cached: Promise<HomepageData> | null = null;

/**
 * Homepage data hook: renders the hardcoded defaults immediately
 * (no layout shift / no blank hero), then swaps in API content
 * when it arrives. One shared request per page load.
 */
export function useHomepageContent(): HomepageData {
  const [data, setData] = useState<HomepageData>(DEFAULT_HOMEPAGE_DATA);
  useEffect(() => {
    let live = true;
    cached ??= fetchHomepageContent();
    cached.then((next) => {
      if (live) setData(next);
    });
    return () => {
      live = false;
    };
  }, []);
  return data;
}
