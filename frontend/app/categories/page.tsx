import type { Metadata } from "next";
import { CategoriesPage } from "@/components/CategoriesLookbookPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Categories — Fabriklo",
  description: "Pick your colour — Fabriklo tops, layers, bottoms and accessories.",
  path: "/categories",
});
export default function Page() { return <CategoriesPage />; }
