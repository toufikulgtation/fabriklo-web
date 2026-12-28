import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Response } from "express";
import type { User } from "@prisma/client";

export const COOKIE_NAME = "fabriklo_token";
const isProd = () => process.env.NODE_ENV === "production";

export function jwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error("JWT_SECRET must be set (min 32 chars)");
  return s;
}
export const hashPassword = (p: string) => bcrypt.hash(p, 12);
export const verifyPassword = (p: string, h: string) => bcrypt.compare(p, h);

export function signToken(user: Pick<User, "id" | "role">): string {
  return jwt.sign({ sub: user.id, role: user.role }, jwtSecret(), { expiresIn: "7d" });
}
export function verifyToken(token: string): { sub: string; role: string } {
  return jwt.verify(token, jwtSecret()) as { sub: string; role: string };
}
export function setAuthCookie(res: Response, token: string) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true, sameSite: isProd() ? "none" : "lax", secure: isProd(),
    maxAge: 7 * 24 * 60 * 60 * 1000, path: "/",
  });
}
export function clearAuthCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: isProd() ? "none" : "lax", secure: isProd(), path: "/" });
}
export function publicUser(u: User) {
  return { id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role,
    phoneVerified: u.phoneVerified, addressLabel: u.addressLabel, addressName: u.addressName,
    addressPhone: u.addressPhone, addressZone: u.addressZone, address: u.address, createdAt: u.createdAt };
}
export const normalizePhone = (v: string) => {
  const d = v.replace(/[\s-]/g, "");
  if (/^\+8801[3-9]\d{8}$/.test(d)) return "0" + d.slice(4);
  if (/^8801[3-9]\d{8}$/.test(d)) return "0" + d.slice(3);
  return d;
};
export const phoneOk = (v: string) => /^01[3-9]\d{8}$/.test(normalizePhone(v));
export const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
export const makeOtp = () => String(crypto.randomInt(100000, 1000000));
export const hashOtp = (phone: string, code: string) =>
  crypto.createHash("sha256").update(`${phone}:${code}:${jwtSecret()}`).digest("hex");

export async function sendOtpSms(phone: string, code: string) {
  const url = process.env.SMS_API_URL, key = process.env.SMS_API_KEY;
  if (!url || !key) {
    if (isProd()) throw new Error("SMS provider not configured (SMS_API_URL/SMS_API_KEY)");
    console.log(`[Fabriklo OTP] ${phone} -> ${code} (dev only, set SMS_API_URL to send real SMS)`);
    return;
  }
  const res = await fetch(url, { method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ to: phone, message: `Your Fabriklo code is ${code}. Valid for 5 minutes.` }) });
  if (!res.ok) throw new Error(`SMS send failed: ${res.status}`);
}
