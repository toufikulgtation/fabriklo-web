import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PRODUCTS } from "@/lib/catalog";
import ProductDetailsView from "@/components/ProductDetailsView";
import { fetchPublicProduct } from "@/lib/storefront";
import { SITE_URL, pageMetadata } from "@/lib/seo";

interface ProductPageProps {
  params: Promise<{ id: string }>;
}

// Seeded ids are prerendered; admin-created ids render on demand.
export const dynamicParams = true;
export function generateStaticParams() {
  return PRODUCTS.map((p) => ({ id: p.id }));
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { id } = await params;
  const { product } = await fetchPublicProduct(id);
  if (!product) {
    return { title: "Piece Not Found — Fabriklo" };
  }
  return pageMetadata({
    title: `${product.name} — Fabriklo`,
    description: `${product.desc} · ${product.colourName}. Not for everyone. Always for you!`,
    path: `/products/${product.id}`,
    image: product.img,
  });
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { id } = await params;
  const { product } = await fetchPublicProduct(id);
  if (!product) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.desc,
    image: product.img.startsWith("http") ? product.img : `${SITE_URL}${product.img}`,
    category: product.categoryLabel ?? product.cat,
    color: product.colourName,
    brand: { "@type": "Brand", name: "Fabriklo" },
    offers: {
      "@type": "Offer",
      url: `${SITE_URL}/products/${product.id}`,
      priceCurrency: "BDT",
      price: product.price,
      availability:
        product.stock === 0
          ? "https://schema.org/OutOfStock"
          : "https://schema.org/InStock",
    },
  };
  return (
    <>
      <script type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ProductDetailsView product={product} />
    </>
  );
}
