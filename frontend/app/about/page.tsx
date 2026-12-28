import type { Metadata } from "next";
import { About } from "@/components/InfoPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "About — Fabriklo",
  description: "It's you. The Fabriklo story — different colours, one stitch.",
  path: "/about",
});
export default function Page() { return <About />; }
