import type { Metadata } from "next";
import { Delivery } from "@/components/InfoPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Delivery — Fabriklo",
  description: "Delivery charges and timelines across Bangladesh. Cash on delivery.",
  path: "/delivery",
});
export default function Page() { return <Delivery />; }
