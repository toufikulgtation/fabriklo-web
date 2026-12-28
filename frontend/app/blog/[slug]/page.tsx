import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { POSTS, postBySlug } from "@/lib/blog";
import { BlogDetail } from "@/components/BlogViews";
import { fetchBlogPost } from "@/lib/storefront";
import { SITE_URL, pageMetadata } from "@/lib/seo";

interface Props { params: Promise<{ slug: string }>; }

// Seeded slugs prerender; admin-published slugs render on demand
// instead of 404ing.
export const dynamicParams = true;
export function generateStaticParams() { return POSTS.map((p) => ({ slug: p.slug })); }

async function resolvePost(slug: string) {
  // API first (admin posts + edits), seeded post only when API offline.
  const api = await fetchBlogPost(slug);
  return api ?? postBySlug(slug) ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await resolvePost(slug);
  if (!post) return { title: "Story Not Found — Fabriklo" };
  return pageMetadata({
    title: `${post.title} — Fabriklo Blog`,
    description: post.excerpt,
    path: `/blog/${post.slug}`,
    image: post.img,
    type: "article",
  });
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const post = await resolvePost(slug);
  if (!post) notFound();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.excerpt,
    image: post.img.startsWith("http") ? post.img : `${SITE_URL}${post.img}`,
    author: { "@type": "Organization", name: "Fabriklo Studio" },
    publisher: { "@type": "Organization", name: "Fabriklo" },
    mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
  };
  return (
    <>
      <script type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <BlogDetail post={post} />
    </>
  );
}
