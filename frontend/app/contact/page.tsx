import type { Metadata } from "next";
import { Contact } from "@/components/InfoPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Contact — Fabriklo",
  description: "Talk to the Fabriklo studio in Uttara, Dhaka.",
  path: "/contact",
});
export default function Page() { return <Contact />; }
