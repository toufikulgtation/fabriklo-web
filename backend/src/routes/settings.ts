import { Router } from "express";
import { publicSettings } from "../lib/settings.js";

const router = Router();

// GET /api/settings/public — checkout-safe store settings:
// delivery zones/fees, free-shipping threshold and enabled payment
// methods (cod/bkash/card) from the admin delivery/payment settings.
// GET /api/settings is the same payload (alias).
async function handler(
  _req: import("express").Request,
  res: import("express").Response,
) {
  try {
    const settings = await publicSettings();
    res.setHeader(
      "Cache-Control",
      "public, max-age=60, stale-while-revalidate=300",
    );
    res.json({ settings, ...settings });
  } catch (err) {
    console.error("GET /api/settings/public error:", err);
    res.status(500).json({ error: "Failed to load store settings" });
  }
}

router.get("/public", handler);
router.get("/", handler);

export default router;
