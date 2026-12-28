import type { Metadata } from "next";

/** Canonical base. Set NEXT_PUBLIC_SITE_URL in production (no trailing slash needed). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://fabriklo-web.vercel.app").replace(/\/$/, "");
export const SITE_NAME = "Fabriklo";
export const SITE_TAGLINE = "Not for everyone. Always for you!";

export function pageMetadata(opts: {
  title: string; description: string; path?: string; image?: string; type?: "website" | "article";
}): Metadata {
  const url = `${SITE_URL}${opts.path ?? ""}`;
  const image = opts.image ? (opts.image.startsWith("http") ? opts.image : `${SITE_URL}${opts.image}`) : `${SITE_URL}/brand/fabriklo-navbar-logo.png`;
  return {
    title: opts.title,
    description: opts.description,
    alternates: { canonical: url },
    openGraph: {
      title: opts.title, description: opts.description, url,
      siteName: SITE_NAME, type: opts.type ?? "website", locale: "en_BD",
      images: [{ url: image, alt: opts.title }],
    },
    twitter: { card: "summary_large_image", title: opts.title, description: opts.description, images: [image] },
  };
}

export const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: SITE_NAME,
  slogan: SITE_TAGLINE,
  url: SITE_URL,
  logo: `${SITE_URL}/brand/fabriklo-navbar-logo.png`,
};

export const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: SITE_URL,
  potentialAction: {
    "@type": "SearchAction",
    target: `${SITE_URL}/shop?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
};
