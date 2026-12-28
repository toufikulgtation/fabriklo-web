import type { Metadata } from "next";
import CartView from "@/components/CartView";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Your Bag — Fabriklo",
  description: "Your Fabriklo bag.",
  path: "/cart",
});
export default function Page() { return <CartView />; }
