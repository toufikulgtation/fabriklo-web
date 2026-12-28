-- Fabriklo CMS: homepage hero slides.
-- Site-content blocks (hero copy, marquee, categories, lookbook, story,
-- newsletter, footer) reuse the existing "StoreSetting" table with keys
-- "content:<key>" and JSON-string values, so no table is added for them.

CREATE TABLE "HeroSlide" (
    "id" TEXT NOT NULL,
    "productId" TEXT,
    "title" TEXT NOT NULL,
    "tagline" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "ctaLabel" TEXT NOT NULL DEFAULT 'View Details',
    "ctaHref" TEXT NOT NULL DEFAULT '/shop',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HeroSlide_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "HeroSlide_active_sortOrder_idx" ON "HeroSlide"("active", "sortOrder");
CREATE INDEX "HeroSlide_productId_idx" ON "HeroSlide"("productId");

ALTER TABLE "HeroSlide" ADD CONSTRAINT "HeroSlide_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
