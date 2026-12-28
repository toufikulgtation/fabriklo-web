"use client";

import { useEffect, useState } from "react";
import { PRODUCTS, type Product } from "./catalog";
import {
  DEFAULT_SETTINGS, fetchPublicProducts, fetchPublicSettings, type PublicSettings,
} from "./storefront";

/**
 * Storefront products from the backend public API. Starts from the
 * seeded catalog for first paint, then swaps in API products (admin
 * products included, unpublished filtered). Seeded data remains only
 * when the API is offline.
 */
export function useProducts(): { products: Product[]; source: "api" | "fallback" | "loading" } {
  const [state, setState] = useState<{ products: Product[]; source: "api" | "fallback" | "loading" }>(
    { products: [...PRODUCTS], source: "loading" },
  );
  useEffect(() => {
    let live = true;
    fetchPublicProducts().then((r) => { if (live) setState(r); });
    return () => { live = false; };
  }, []);
  return state;
}

/** Delivery charges / free threshold / enabled payment methods. */
export function usePublicSettings(): PublicSettings {
  const [settings, setSettings] = useState<PublicSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    let live = true;
    fetchPublicSettings().then((s) => { if (live) setSettings(s); });
    return () => { live = false; };
  }, []);
  return settings;
}
