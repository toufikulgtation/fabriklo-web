import type { Metadata } from "next";
import { OrderSuccessView } from "@/components/OrderViews";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Order Placed — Fabriklo",
  description: "Your Fabriklo order has been placed.",
  path: "/order-success",
});
export default function Page() { return <OrderSuccessView />; }
