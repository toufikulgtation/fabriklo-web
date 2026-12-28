import type { MetadataRoute } from "next";
import { PRODUCTS } from "@/lib/catalog";
import { POSTS } from "@/lib/blog";
import { SITE_URL } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const main = ["", "/shop", "/categories", "/fit-room", "/lookbook", "/blog",
    "/about", "/faq", "/contact", "/size-guide", "/delivery", "/returns"]
    .map((path) => ({
      url: `${SITE_URL}${path || "/"}`,
      lastModified: now,
      changeFrequency: (path === "" || path === "/shop" ? "weekly" : "monthly") as "weekly" | "monthly",
      priority: path === "" ? 1 : path === "/shop" ? 0.9 : 0.7,
    }));
  const products = PRODUCTS.map((p) => ({
    url: `${SITE_URL}/products/${p.id}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));
  const posts = POSTS.map((p) => ({
    url: `${SITE_URL}/blog/${p.slug}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));
  return [...main, ...products, ...posts];
}
