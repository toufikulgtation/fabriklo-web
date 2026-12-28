import type { Metadata } from "next";
import { LookbookPage } from "@/components/CategoriesLookbookPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Lookbook — Fabriklo",
  description: "Fabriklo worn your way — colour stories from the street.",
  path: "/lookbook",
});
export default function Page() { return <LookbookPage />; }
