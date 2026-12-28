import type { Metadata } from "next";
import WishlistView from "@/components/WishlistView";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Wishlist — Fabriklo",
  description: "Pieces you saved for later at Fabriklo.",
  path: "/wishlist",
});
export default function Page() { return <WishlistView />; }
