import type { Metadata } from "next";
import DashboardView from "@/components/DashboardView";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "My Account — Fabriklo",
  description: "Your Fabriklo orders, wishlist, returns and profile.",
  path: "/dashboard",
});
export default function Page() { return <DashboardView />; }
