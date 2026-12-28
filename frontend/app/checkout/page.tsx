import type { Metadata } from "next";
import CheckoutView from "@/components/CheckoutView";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Checkout — Fabriklo",
  description: "Complete your Fabriklo order. Cash on delivery across Bangladesh.",
  path: "/checkout",
});
export default function Page() { return <CheckoutView />; }
