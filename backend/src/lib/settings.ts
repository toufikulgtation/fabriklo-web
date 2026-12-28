import { prisma } from "./prisma.js";

/**
 * Store settings (delivery / payment / store) stored as JSON strings in
 * StoreSetting rows keyed "settings:<group>". Single source of truth for
 * defaults + normalization, shared by the admin settings routes, the
 * public checkout settings endpoint and order creation, so the fee /
 * payment flags a customer sees are exactly the ones checkout enforces.
 */

export const SETTINGS_DEFAULTS = {
  delivery: { dhakaCharge: 60, outsideCharge: 120, freeAbove: 3000, cod: true },
  payment: { cod: true, bkash: true, card: false, advanceOutside: false },
  store: {
    name: "Fabriklo",
    tagline: "Not for everyone. Always for you!",
    supportPhone: "",
    maintenance: false,
  },
} as const;

export type SettingsGroup = keyof typeof SETTINGS_DEFAULTS;
export const isSettingsGroup = (v: string): v is SettingsGroup => v in SETTINGS_DEFAULTS;

const moneyOr = (v: unknown, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : fallback;
};
const boolOr = (v: unknown, fallback: boolean): boolean =>
  typeof v === "boolean" ? v : fallback;
const textOr = (v: unknown, fallback: string, max = 200): string =>
  typeof v === "string" ? v.trim().slice(0, max) : fallback;

/** Coerce one settings group to known keys with sane types (never throws). */
export function normalizeSettings(
  group: SettingsGroup,
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const d = SETTINGS_DEFAULTS[group] as Record<string, unknown>;
  if (group === "delivery") {
    return {
      dhakaCharge: moneyOr(raw.dhakaCharge, d.dhakaCharge as number),
      outsideCharge: moneyOr(raw.outsideCharge, d.outsideCharge as number),
      // 0 = free shipping disabled.
      freeAbove: moneyOr(raw.freeAbove, d.freeAbove as number),
      cod: boolOr(raw.cod, d.cod as boolean),
    };
  }
  if (group === "payment") {
    return {
      cod: boolOr(raw.cod, d.cod as boolean),
      bkash: boolOr(raw.bkash, d.bkash as boolean),
      card: boolOr(raw.card, d.card as boolean),
      advanceOutside: boolOr(raw.advanceOutside, d.advanceOutside as boolean),
    };
  }
  return {
    name: textOr(raw.name, d.name as string, 120),
    tagline: textOr(raw.tagline, d.tagline as string, 300),
    supportPhone: textOr(raw.supportPhone, d.supportPhone as string, 30),
    maintenance: boolOr(raw.maintenance, d.maintenance as boolean),
  };
}

export async function readSettings(
  group: SettingsGroup,
): Promise<Record<string, unknown>> {
  const row = await prisma.storeSetting.findUnique({
    where: { key: `settings:${group}` },
  });
  let stored: Record<string, unknown> = {};
  if (row) {
    try {
      const parsed: unknown = JSON.parse(row.value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        stored = parsed as Record<string, unknown>;
      }
    } catch {
      /* corrupt row -> defaults, never crash checkout */
    }
  }
  return normalizeSettings(group, { ...SETTINGS_DEFAULTS[group], ...stored });
}

export interface CheckoutSettings {
  delivery: {
    dhakaCharge: number;
    outsideCharge: number;
    freeAbove: number;
    cod: boolean;
    zones: Array<{ id: "dhaka" | "outside"; label: string; fee: number }>;
  };
  payment: { cod: boolean; bkash: boolean; card: boolean; advanceOutside: boolean };
}

/** Typed delivery + payment settings used by checkout enforcement. */
export async function readCheckoutSettings(): Promise<CheckoutSettings> {
  const [delivery, payment] = await Promise.all([
    readSettings("delivery"),
    readSettings("payment"),
  ]);
  const dhakaCharge = delivery.dhakaCharge as number;
  const outsideCharge = delivery.outsideCharge as number;
  return {
    delivery: {
      dhakaCharge,
      outsideCharge,
      freeAbove: delivery.freeAbove as number,
      cod: delivery.cod as boolean,
      zones: [
        { id: "dhaka", label: "Inside Dhaka", fee: dhakaCharge },
        { id: "outside", label: "Outside Dhaka", fee: outsideCharge },
      ],
    },
    payment: {
      cod: payment.cod as boolean,
      bkash: payment.bkash as boolean,
      card: payment.card as boolean,
      advanceOutside: payment.advanceOutside as boolean,
    },
  };
}

/** Shipping fee for a zone/subtotal; free at/above freeAbove (0 = disabled). */
export function shippingFor(
  settings: CheckoutSettings,
  zone: string,
  subtotal: number,
): number {
  const { freeAbove } = settings.delivery;
  if (freeAbove > 0 && subtotal >= freeAbove) return 0;
  return zone === "dhaka"
    ? settings.delivery.dhakaCharge
    : settings.delivery.outsideCharge;
}

/**
 * Public shape for GET /api/settings/public. Only checkout-safe fields:
 * delivery zones/fees, free-shipping threshold, enabled payment methods
 * and basic store identity. No maintenance flag or admin internals.
 * Both nested groups and flat aliases are returned for frontend ease.
 */
export async function publicSettings() {
  const [checkout, store] = await Promise.all([
    readCheckoutSettings(),
    readSettings("store"),
  ]);
  const paymentMethods = {
    cod: checkout.payment.cod,
    bkash: checkout.payment.bkash,
    card: checkout.payment.card,
  };
  return {
    delivery: {
      ...checkout.delivery,
      freeShippingThreshold: checkout.delivery.freeAbove,
    },
    payment: { ...checkout.payment, methods: paymentMethods },
    paymentMethods,
    store: {
      name: store.name as string,
      tagline: store.tagline as string,
      supportPhone: store.supportPhone as string,
    },
  };
}
