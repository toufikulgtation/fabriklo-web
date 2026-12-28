import type { Metadata } from "next";
import { BlogList } from "@/components/BlogViews";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Blog — Fabriklo",
  description: "Styling notes, fit guides and fabric care from the Fabriklo studio.",
  path: "/blog",
});

export default function Page() { return <BlogList />; }
