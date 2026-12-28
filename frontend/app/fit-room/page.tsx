import type { Metadata } from "next";
import FitRoomPage from "@/components/FitRoomPage";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Fit Room — Fabriklo",
  description: "Try Fabriklo pieces on a model and build your full fit.",
  path: "/fit-room",
});
export default function Page() { return <FitRoomPage />; }
