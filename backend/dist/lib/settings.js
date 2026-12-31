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
};
export const isSettingsGroup = (v) => v in SETTINGS_DEFAULTS;
const moneyOr = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : fallback;
};
const boolOr = (v, fallback) => typeof v === "boolean" ? v : fallback;
const textOr = (v, fallback, max = 200) => typeof v === "string" ? v.trim().slice(0, max) : fallback;
/** Coerce one settings group to known keys with sane types (never throws). */
export function normalizeSettings(group, raw) {
    const d = SETTINGS_DEFAULTS[group];
    if (group === "delivery") {
        return {
            dhakaCharge: moneyOr(raw.dhakaCharge, d.dhakaCharge),
            outsideCharge: moneyOr(raw.outsideCharge, d.outsideCharge),
            // 0 = free shipping disabled.
            freeAbove: moneyOr(raw.freeAbove, d.freeAbove),
            cod: boolOr(raw.cod, d.cod),
        };
    }
    if (group === "payment") {
        return {
            cod: boolOr(raw.cod, d.cod),
            bkash: boolOr(raw.bkash, d.bkash),
            card: boolOr(raw.card, d.card),
            advanceOutside: boolOr(raw.advanceOutside, d.advanceOutside),
        };
    }
    return {
        name: textOr(raw.name, d.name, 120),
        tagline: textOr(raw.tagline, d.tagline, 300),
        supportPhone: textOr(raw.supportPhone, d.supportPhone, 30),
        maintenance: boolOr(raw.maintenance, d.maintenance),
    };
}
export async function readSettings(group) {
    const row = await prisma.storeSetting.findUnique({
        where: { key: `settings:${group}` },
    });
    let stored = {};
    if (row) {
        try {
            const parsed = JSON.parse(row.value);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                stored = parsed;
            }
        }
        catch {
            /* corrupt row -> defaults, never crash checkout */
        }
    }
    return normalizeSettings(group, { ...SETTINGS_DEFAULTS[group], ...stored });
}
/** Typed delivery + payment settings used by checkout enforcement. */
export async function readCheckoutSettings() {
    const [delivery, payment] = await Promise.all([
        readSettings("delivery"),
        readSettings("payment"),
    ]);
    const dhakaCharge = delivery.dhakaCharge;
    const outsideCharge = delivery.outsideCharge;
    return {
        delivery: {
            dhakaCharge,
            outsideCharge,
            freeAbove: delivery.freeAbove,
            cod: delivery.cod,
            zones: [
                { id: "dhaka", label: "Inside Dhaka", fee: dhakaCharge },
                { id: "outside", label: "Outside Dhaka", fee: outsideCharge },
            ],
        },
        payment: {
            cod: payment.cod,
            bkash: payment.bkash,
            card: payment.card,
            advanceOutside: payment.advanceOutside,
        },
    };
}
/** Shipping fee for a zone/subtotal; free at/above freeAbove (0 = disabled). */
export function shippingFor(settings, zone, subtotal) {
    const { freeAbove } = settings.delivery;
    if (freeAbove > 0 && subtotal >= freeAbove)
        return 0;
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
            name: store.name,
            tagline: store.tagline,
            supportPhone: store.supportPhone,
        },
    };
}
