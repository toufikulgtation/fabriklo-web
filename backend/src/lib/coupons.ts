import type { Coupon } from "@prisma/client";
import { prisma } from "./prisma.js";

export interface CouponEvaluation {
  valid: boolean;
  error?: string;
  code: string;
  type: string; // percent | fixed | freeship
  value: number;
  /** Merchandise discount in BDT (0 for freeship). */
  discount: number;
  /** Shipping discount in BDT (full shipping for freeship, else 0). */
  shippingDiscount: number;
  minSpend: number;
  usageLimit: number | null;
  usedCount: number;
  expiresAt: Date | null;
}

const invalid = (code: string, error: string, c?: Coupon): CouponEvaluation => ({
  valid: false, error, code,
  type: c?.type ?? "percent", value: c?.value ?? 0,
  discount: 0, shippingDiscount: 0,
  minSpend: c?.minSpend ?? 0, usageLimit: c?.usageLimit ?? null,
  usedCount: c?.used ?? 0, expiresAt: c?.expiresAt ?? null,
});

/** Pure rule check: active, start/expiry window, minSpend, usage limit. */
export function evaluateCoupon(
  coupon: Coupon | null,
  code: string,
  subtotal: number,
  shipping: number,
  now = new Date(),
): CouponEvaluation {
  if (!coupon) return invalid(code, "This promo code is not valid.");
  if (!coupon.active) return invalid(code, "This promo code is no longer active.", coupon);
  if (coupon.startsAt && coupon.startsAt > now) {
    return invalid(code, "This promo code is not active yet.", coupon);
  }
  if (coupon.expiresAt && coupon.expiresAt < now) {
    return invalid(code, "This promo code has expired.", coupon);
  }
  if (coupon.usageLimit != null && coupon.used >= coupon.usageLimit) {
    return invalid(code, "This promo code has reached its usage limit.", coupon);
  }
  if (subtotal < coupon.minSpend) {
    return invalid(
      code,
      `This promo needs a minimum spend of ৳${coupon.minSpend.toLocaleString("en-IN")}.`,
      coupon,
    );
  }
  let discount = 0;
  let shippingDiscount = 0;
  if (coupon.type === "percent") {
    discount = Math.round((subtotal * Math.min(100, Math.max(0, coupon.value))) / 100);
  } else if (coupon.type === "fixed") {
    discount = Math.min(subtotal, Math.max(0, coupon.value));
  } else if (coupon.type === "freeship") {
    shippingDiscount = Math.max(0, shipping);
  } else {
    return invalid(code, "This promo code is not valid.", coupon);
  }
  return {
    valid: true, code, type: coupon.type, value: coupon.value,
    discount, shippingDiscount,
    minSpend: coupon.minSpend, usageLimit: coupon.usageLimit,
    usedCount: coupon.used, expiresAt: coupon.expiresAt,
  };
}

export async function findAndEvaluateCoupon(
  rawCode: string,
  subtotal: number,
  shipping: number,
): Promise<{ coupon: Coupon | null; evaluation: CouponEvaluation }> {
  const code = rawCode.trim().toUpperCase();
  const coupon = code ? await prisma.coupon.findUnique({ where: { code } }) : null;
  return { coupon, evaluation: evaluateCoupon(coupon, code, subtotal, shipping) };
}
