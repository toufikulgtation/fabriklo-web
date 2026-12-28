import type { Metadata } from "next";
import { TermsConditions } from "@/components/LegalPages";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Terms & Conditions — Fabriklo",
  description: "Fabriklo ordering, cash on delivery, delivery charges, 7-day exchange and refund terms.",
  path: "/terms",
});
export default function Page() { return <TermsConditions />; }
