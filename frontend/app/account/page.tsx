import type { Metadata } from "next";
import AccountPage from "@/components/AccountPage";
import { pageMetadata } from "@/lib/seo";
export const metadata: Metadata = pageMetadata({
  title: "Account — Fabriklo",
  description: "Sign in to your Fabriklo account.",
  path: "/account",
});
export default function Page() { return <AccountPage />; }
