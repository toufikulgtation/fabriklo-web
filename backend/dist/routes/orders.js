import { Router } from "express";
import { DeliveryZone, PaymentMethod, Size } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { optionalAuth } from "../middleware/auth.js";
import { orderLimit, orderLookupLimit } from "../middleware/security.js";
import { readCheckoutSettings, shippingFor } from "../lib/settings.js";
import { notifyNewOrder } from "../lib/events.js";
import { evaluateCoupon } from "../lib/coupons.js";
import { cleanEmail, cleanLongText, cleanText, emailLooksValid, intInRange, phoneMatches, } from "../lib/validate.js";
const router = Router();
const VALID_SIZES = new Set(Object.values(Size));
const VALID_ZONES = new Set(Object.values(DeliveryZone));
const VALID_PAYMENTS = new Set(Object.values(PaymentMethod));
// POST /api/orders
// { customerName, phone, email?, zone, address, note?, paymentMethod,
//   promoCode?, items: [{id|productId, variantId?, size, colour?, qty}] }
// Variant-aware stock + DB coupon validation, all in one transaction.
// Invalid promo -> 400 (validate first via POST /api/coupons/validate).
router.post("/", orderLimit, optionalAuth, async (req, res) => {
    try {
        const body = (req.body ?? {});
        const customerName = cleanText(body.customerName, 120);
        const phone = cleanText(body.phone, 20);
        const email = cleanEmail(body.email) || null;
        const address = cleanLongText(body.address, 500);
        const note = cleanLongText(body.note, 500) || null;
        const zone = cleanText(body.zone, 20);
        const paymentMethod = cleanText(body.paymentMethod, 20);
        const promoCode = cleanText(body.promoCode, 40).toUpperCase() || null;
        const rawItems = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
        if (customerName.length < 2) {
            res.status(400).json({ error: "Valid customer name is required" });
            return;
        }
        if (!/^(\+?880|0)?1[3-9]\d{8}$/.test(phone.replace(/[\s-]/g, ""))) {
            res.status(400).json({ error: "Valid Bangladesh mobile number is required" });
            return;
        }
        if (email && !emailLooksValid(email)) {
            res.status(400).json({ error: "Valid email address is required" });
            return;
        }
        if (address.length < 8) {
            res.status(400).json({ error: "Full delivery address is required" });
            return;
        }
        if (!VALID_ZONES.has(zone)) {
            res.status(400).json({ error: "Invalid delivery zone" });
            return;
        }
        if (!VALID_PAYMENTS.has(paymentMethod)) {
            res.status(400).json({ error: "Invalid payment method" });
            return;
        }
        if (!rawItems.length) {
            res.status(400).json({ error: "Order must contain at least one item" });
            return;
        }
        const normalized = rawItems.map((raw) => {
            const it = (raw ?? {});
            return {
                productId: cleanText(it.productId ?? it.id, 100),
                variantId: cleanText(it.variantId, 100) || null,
                size: cleanText(it.size, 10).toUpperCase(),
                colour: cleanText(it.colour ?? it.color, 80) || null,
                qty: intInRange(it.qty, 1, 99),
            };
        });
        for (const item of normalized) {
            if (!item.productId || !VALID_SIZES.has(item.size) || item.qty == null) {
                res.status(400).json({ error: "Invalid order item payload" });
                return;
            }
        }
        const dbProducts = await prisma.product.findMany({
            // Unpublished products cannot be ordered; they look exactly like
            // unknown products to the caller (no catalogue leak).
            where: {
                published: true,
                id: { in: [...new Set(normalized.map((i) => i.productId))] },
            },
            include: { variants: { where: { active: true } } },
        });
        const productMap = new Map(dbProducts.map((p) => [p.id, p]));
        const lines = [];
        for (const item of normalized) {
            const product = productMap.get(item.productId);
            if (!product) {
                res.status(400).json({ error: `Unknown product: ${item.productId}` });
                return;
            }
            let variant = null;
            if (product.variants.length > 0) {
                variant =
                    product.variants.find((v) => item.variantId && v.id === item.variantId) ??
                        product.variants.find((v) => v.size === item.size &&
                            (!item.colour || v.colour.toLowerCase() === item.colour.toLowerCase())) ??
                        null;
                if (!variant) {
                    res.status(409).json({
                        error: `${product.name} is not available in size ${item.size}${item.colour ? ` / ${item.colour}` : ""}.`,
                    });
                    return;
                }
            }
            else if (item.variantId) {
                res.status(400).json({ error: `Unknown variant for ${product.name}.` });
                return;
            }
            lines.push({
                product,
                variant,
                size: (variant?.size ?? item.size),
                qty: item.qty,
                unitPrice: variant?.price ?? product.price,
            });
        }
        // Aggregate demand per variant / per product for the stock guard.
        const qtyByVariant = new Map();
        const qtyByProduct = new Map();
        for (const line of lines) {
            if (line.variant) {
                const cur = qtyByVariant.get(line.variant.id);
                if (cur)
                    cur.qty += line.qty;
                else
                    qtyByVariant.set(line.variant.id, { variant: line.variant, qty: line.qty });
            }
            else {
                const cur = qtyByProduct.get(line.product.id);
                if (cur)
                    cur.qty += line.qty;
                else
                    qtyByProduct.set(line.product.id, { product: line.product, qty: line.qty });
            }
        }
        for (const { variant, qty } of qtyByVariant.values()) {
            if (variant.stock < qty) {
                res.status(409).json({
                    error: `Only ${Math.max(0, variant.stock)} left in stock for ${variant.colour} / ${variant.size} (${variant.sku}).`,
                });
                return;
            }
        }
        for (const { product, qty } of qtyByProduct.values()) {
            if (product.stock < qty) {
                res.status(409).json({ error: `Only ${Math.max(0, product.stock)} left in stock for ${product.name}.` });
                return;
            }
        }
        const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
        // Delivery fee / free-shipping threshold / enabled payment methods
        // come from the admin settings — the same values the public
        // GET /api/settings/public endpoint shows at checkout.
        const checkout = await readCheckoutSettings();
        const paymentEnabled = checkout.payment[paymentMethod];
        if (paymentEnabled !== true) {
            res.status(400).json({
                error: "That payment method is not available right now. Please choose another.",
                code: "PAYMENT_METHOD_DISABLED",
            });
            return;
        }
        const baseShipping = shippingFor(checkout, zone, subtotal);
        // Promo: DB coupon only (no hardcoded codes). Invalid code fails the
        // order so the customer never silently pays full price.
        let discount = 0;
        let shipping = baseShipping;
        let couponId = null;
        if (promoCode) {
            const coupon = await prisma.coupon.findUnique({ where: { code: promoCode } });
            const evaluation = evaluateCoupon(coupon, promoCode, subtotal, baseShipping);
            if (!coupon || !evaluation.valid) {
                res.status(400).json({ error: evaluation.error ?? "This promo code is not valid.", code: "INVALID_PROMO" });
                return;
            }
            couponId = coupon.id;
            discount = evaluation.discount;
            shipping = Math.max(0, baseShipping - evaluation.shippingDiscount);
        }
        const total = Math.max(0, subtotal - discount + shipping);
        const orderCode = `FAB-${Math.floor(100000 + Math.random() * 900000)}`;
        const order = await prisma.$transaction(async (tx) => {
            for (const [variantId, { qty }] of qtyByVariant) {
                const upd = await tx.productVariant.updateMany({
                    where: {
                        id: variantId, active: true, stock: { gte: qty },
                        product: { published: true },
                    },
                    data: { stock: { decrement: qty } },
                });
                if (upd.count !== 1)
                    throw new Error(`OUT_OF_STOCK:${variantId}`);
            }
            for (const [pid, { qty }] of qtyByProduct) {
                const upd = await tx.product.updateMany({
                    where: { id: pid, published: true, stock: { gte: qty } },
                    data: { stock: { decrement: qty } },
                });
                if (upd.count !== 1)
                    throw new Error(`OUT_OF_STOCK:${pid}`);
            }
            if (couponId) {
                // Guarded increment: re-checks active/expiry/usage inside the tx.
                const coupon = await tx.coupon.findUnique({ where: { id: couponId } });
                const recheck = coupon
                    ? evaluateCoupon(coupon, promoCode, subtotal, baseShipping)
                    : null;
                if (!coupon || !recheck?.valid)
                    throw new Error("INVALID_PROMO");
                const upd = await tx.coupon.updateMany({
                    where: {
                        id: couponId,
                        active: true,
                        ...(coupon.usageLimit != null ? { used: { lt: coupon.usageLimit } } : {}),
                    },
                    data: { used: { increment: 1 } },
                });
                if (upd.count !== 1)
                    throw new Error("INVALID_PROMO");
            }
            return tx.order.create({
                data: {
                    userId: req.userId ?? null,
                    orderCode,
                    customerName,
                    phone,
                    email,
                    zone: zone,
                    address,
                    note,
                    paymentMethod: paymentMethod,
                    promoCode: couponId ? promoCode : null,
                    subtotal,
                    discount,
                    shipping,
                    total,
                    items: {
                        create: lines.map((l) => ({
                            productId: l.product.id,
                            variantId: l.variant?.id ?? null,
                            productName: l.product.name,
                            variantSku: l.variant?.sku ?? null,
                            variantColour: l.variant?.colour ?? null,
                            size: l.size,
                            qty: l.qty,
                            unitPrice: l.unitPrice,
                        })),
                    },
                },
                include: { items: { include: { product: true, variant: true } } },
            });
        });
        // Real-time admin alert: DB row + SSE broadcast (best-effort, never blocks checkout).
        await notifyNewOrder(order);
        res.status(201).json({ order });
    }
    catch (err) {
        if (err instanceof Error && err.message.startsWith("OUT_OF_STOCK:")) {
            res.status(409).json({ error: "One item just went out of stock. Please review your bag." });
            return;
        }
        if (err instanceof Error && err.message === "INVALID_PROMO") {
            res.status(400).json({ error: "This promo code is no longer valid.", code: "INVALID_PROMO" });
            return;
        }
        console.error("POST /api/orders error:", err);
        res.status(500).json({ error: "Failed to create order" });
    }
});
// GET /api/orders/:orderCode?phone=01... — order tracking.
// Phone is REQUIRED and must match the order phone. Missing phone,
// wrong phone and unknown code all return the same generic 404, so
// order codes cannot be enumerated and no customer PII leaks.
router.get("/:orderCode", orderLookupLimit, async (req, res) => {
    try {
        const orderCode = cleanText(req.params.orderCode, 40).toUpperCase();
        const phone = cleanText(req.query.phone, 20);
        const order = orderCode
            ? await prisma.order.findUnique({
                where: { orderCode },
                include: { items: { include: { product: true, variant: true } } },
            })
            : null;
        if (!order || !phoneMatches(order.phone, phone)) {
            res.status(404).json({ error: "Order not found." });
            return;
        }
        res.json({ order });
    }
    catch (err) {
        console.error("GET /api/orders/:orderCode error:", err);
        res.status(500).json({ error: "Failed to fetch order" });
    }
});
export default router;
