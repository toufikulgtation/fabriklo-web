/**
 * Central API base (P0 #12).
 * Production MUST set NEXT_PUBLIC_API_URL. If it is missing in a
 * production build we never silently fall back to localhost: requests
 * go to the same origin (relative /api/...) and a config error is
 * logged, so a misconfigured deploy fails visibly instead of quietly
 * talking to the visitor's own machine. Localhost is dev-only.
 */
const raw = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
const isProd = process.env.NODE_ENV === "production";

export const API_CONFIGURED = raw.length > 0;
export const API_URL: string = raw || (isProd ? "" : "http://localhost:4000");
export const API_BASE = API_URL;

if (isProd && !API_CONFIGURED && typeof console !== "undefined") {
  console.error(
    "[Fabriklo] NEXT_PUBLIC_API_URL is not set in production. " +
    "API calls will use same-origin /api paths. Set NEXT_PUBLIC_API_URL to the backend origin and redeploy."
  );
}

/** Build an API URL from a path like "/api/products". */
export function apiUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${API_URL}${p}`;
}
