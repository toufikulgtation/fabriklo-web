import type { NextFunction, Request, Response } from "express";

/**
 * In-memory rate limiting (per IP + bucket). Single-instance only —
 * move to Redis if the API is scaled out. Limits are env-tunable:
 * RATE_LIMIT_GLOBAL (per 15 min, default 600) etc. Set 0 to disable a bucket.
 */
const hits = new Map<string, { count: number; reset: number }>();

// Opportunistic cleanup so the map cannot grow unbounded.
let lastSweep = Date.now();
function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, v] of hits) if (v.reset < now) hits.delete(key);
}

export function rateLimit(bucket: string, max: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (max <= 0) { next(); return; }
    const now = Date.now();
    sweep(now);
    const key = `${bucket}:${req.ip ?? "unknown"}`;
    const cur = hits.get(key);
    if (!cur || cur.reset < now) {
      hits.set(key, { count: 1, reset: now + windowMs });
      next();
      return;
    }
    cur.count += 1;
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - cur.count)));
    if (cur.count > max) {
      res.setHeader("Retry-After", String(Math.ceil((cur.reset - now) / 1000)));
      res.status(429).json({ error: "Too many attempts. Try again in a few minutes." });
      return;
    }
    next();
  };
}

const envLimit = (name: string, fallback: number): number => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : fallback;
};

const MIN15 = 15 * 60 * 1000;

/** Whole-API ceiling. Skips health checks and the admin SSE stream. */
export const globalLimit = rateLimit("global", envLimit("RATE_LIMIT_GLOBAL", 600), MIN15);
export const authLimit = rateLimit("auth", envLimit("RATE_LIMIT_AUTH", 20), MIN15);
export const otpLimit = rateLimit("otp", envLimit("RATE_LIMIT_OTP", 5), MIN15);
export const orderLimit = rateLimit("order", envLimit("RATE_LIMIT_ORDER", 10), MIN15);
export const reviewLimit = rateLimit("review", envLimit("RATE_LIMIT_REVIEW", 5), 60 * 60 * 1000);
export const returnLimit = rateLimit("return", envLimit("RATE_LIMIT_RETURN", 5), 60 * 60 * 1000);
export const couponLimit = rateLimit("coupon", envLimit("RATE_LIMIT_COUPON", 30), MIN15);
export const newsletterLimit = rateLimit("newsletter", envLimit("RATE_LIMIT_NEWSLETTER", 10), MIN15);
export const searchLimit = rateLimit("search", envLimit("RATE_LIMIT_SEARCH", 120), MIN15);
export const contactLimit = rateLimit("contact", envLimit("RATE_LIMIT_CONTACT", 5), 60 * 60 * 1000);
export const orderLookupLimit = rateLimit("order-lookup", envLimit("RATE_LIMIT_ORDER_LOOKUP", 30), MIN15);

/** Strict CORS origin list: CORS_ORIGINS, falling back to FRONTEND_ORIGIN. */
export function allowedOrigins(): string[] {
  // Production never falls back to localhost: assertProductionEnv()
  // (src/lib/env.ts) refuses startup when no origin is configured.
  const fallback =
    process.env.NODE_ENV === "production" ? "" : "http://localhost:3000";
  const raw = process.env.CORS_ORIGINS ?? process.env.FRONTEND_ORIGIN ?? fallback;
  return raw.split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean);
}
