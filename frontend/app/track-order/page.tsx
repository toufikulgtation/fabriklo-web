import type { Metadata } from "next";
import { TrackOrderView } from "@/components/OrderViews";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Track Order — Fabriklo",
  description: "Track your Fabriklo order with your order code and mobile number.",
  path: "/track-order",
});
export default function Page() { return <TrackOrderView />; }
