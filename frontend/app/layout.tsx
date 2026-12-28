import type { Metadata } from "next";
import "./globals.css";
import "./pg-pages.css";
import "./storefront.css";
import Analytics from "@/components/Analytics";
import { SITE_NAME, SITE_TAGLINE, SITE_URL, organizationJsonLd, pageMetadata, websiteJsonLd } from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  ...pageMetadata({
    title: `${SITE_NAME} — It's you`,
    description: `${SITE_NAME} clothing — ${SITE_TAGLINE} Premium animated storefront.`,
    path: "/",
  }),
  // No title template: page titles already carry the brand suffix.
  title: `${SITE_NAME} — It's you`,
  keywords: ["Fabriklo", "clothing Bangladesh", "streetwear Dhaka", "hoodie", "boxy tee", "cargo trouser"],
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* display=swap already set: text paints with fallback, no FOIT block. */}
        <link
          href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo:ital,wght@0,400;0,500;0,600;0,700;0,800;1,500;1,600&family=Bebas+Neue&display=swap"
          rel="stylesheet"
        />
        <script type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }} />
        <script type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }} />
      </head>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
