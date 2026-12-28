import type { Metadata } from "next";
import { PrivacyPolicy } from "@/components/LegalPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy — Fabriklo",
  description: "How Fabriklo collects, uses and protects your information when you shop with us in Bangladesh.",
  path: "/privacy",
});
export default function Page() { return <PrivacyPolicy />; }
