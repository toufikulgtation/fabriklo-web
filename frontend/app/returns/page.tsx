import type { Metadata } from "next";
import { Returns } from "@/components/InfoPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Returns & Exchange — Fabriklo",
  description: "7-day size and colour exchange at Fabriklo.",
  path: "/returns",
});
export default function Page() { return <Returns />; }
