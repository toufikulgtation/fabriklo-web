import type { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { COOKIE_NAME, verifyToken } from "../lib/auth.js";
export { rateLimit } from "./security.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { userId?: string; userRole?: string; } }
}

function tokenFrom(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
  const cookie = req.headers.cookie ?? "";
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE_NAME) return decodeURIComponent(v.join("="));
  }
  return null;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = tokenFrom(req);
    if (!token) { res.status(401).json({ error: "Please sign in." }); return; }
    const payload = verifyToken(token);
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, role: true } });
    if (!user) { res.status(401).json({ error: "Session expired. Please sign in again." }); return; }
    req.userId = user.id; req.userRole = user.role; next();
  } catch { res.status(401).json({ error: "Session expired. Please sign in again." }); }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.userRole !== "admin") { res.status(403).json({ error: "Admin access only." }); return; }
  next();
}

// Rate limiting lives in middleware/security.ts (bucketed, env-tunable).

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = tokenFrom(req);
    if (token) {
      const payload = verifyToken(token);
      const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, role: true } });
      if (user) { req.userId = user.id; req.userRole = user.role; }
    }
  } catch { /* guest checkout */ }
  next();
}
