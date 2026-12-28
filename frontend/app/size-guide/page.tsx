import type { Metadata } from "next";
import { SizeGuide } from "@/components/InfoPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Size Guide — Fabriklo",
  description: "Find your Fabriklo fit — boxy, relaxed, true to the chart.",
  path: "/size-guide",
});
export default function Page() { return <SizeGuide />; }
