import type { Metadata } from "next";
import ShopView from "@/components/ShopView";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Shop — Fabriklo",
  description: "Shop the Fabriklo Drop 01 collection — hoodies, boxy tees, cargos and more.",
  path: "/shop",
});
export default function Page() { return <ShopView />; }
