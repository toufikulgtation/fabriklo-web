import type { Metadata } from "next";
import AccountPage from "@/components/AccountPage";

export const metadata: Metadata = {
  title: "Account — Fabriklo",
  description: "Sign in or create your Fabriklo account. Not for everyone. Always for you!",
};

export default function Page() {
  return <AccountPage />;
}
