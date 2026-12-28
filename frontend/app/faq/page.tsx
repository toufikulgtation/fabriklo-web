import type { Metadata } from "next";
import { Faq } from "@/components/InfoPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "FAQ — Fabriklo",
  description: "Ordering, delivery, sizing and exchange answers.",
  path: "/faq",
});
export default function Page() { return <Faq />; }
