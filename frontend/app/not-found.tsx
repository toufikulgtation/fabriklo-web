import type { Metadata } from "next";
import NotFoundView from "@/components/NotFoundView";
export const metadata: Metadata = { title: "404 — Fabriklo", description: "This page came unstitched. Search the drop or head back home." };
export default function NotFound(){ return <NotFoundView />; }
