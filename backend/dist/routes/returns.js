import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { notifyAdmin } from "../lib/events.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { orderLookupLimit, returnLimit } from "../middleware/security.js";
import { cleanEmail, cleanLongText, cleanText, emailLooksValid, intInRange, oneOf, phoneMatches, } from "../lib/validate.js";
const router = Router();
export const RETURN_TYPES = ["return", "exchange"];
export const RETURN_STATUSES = [
    "pending", "approved", "rejected", "received", "refunded", "exchanged",
];
// POST /api/returns
// { orderCode, phone, type: "return"|"exchange", reason, details?,
//   email?, items: [{productId, variantId?, size?, qty,
//                    exchangeSize?, exchangeColour?}] }
// Auth optional: guests prove ownership with orderCode + order phone.
// Signed-in customers may omit phone when the order belongs to them.
router.post("/", returnLimit, optionalAuth, async (req, res) => {
    try {
        const orderCode = cleanText(req.body?.orderCode, 40).toUpperCase();
        const phone = cleanText(req.body?.phone, 20);
        const type = oneOf(req.body?.type, RETURN_TYPES) ?? "return";
        const reason = cleanText(req.body?.reason, 200);
        const details = cleanLongText(req.body?.details, 2000);
        const email = cleanEmail(req.body?.email) || null;
        const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
        if (!orderCode) {
            res.status(400).json({ error: "Order code is required." });
            return;
        }
        if (reason.length < 3) {
            res.status(400).json({ error: "Please tell us the reason." });
            return;
        }
        if (email && !emailLooksValid(email)) {
            res.status(400).json({ error: "Valid email address is required." });
            return;
        }
        if (!rawItems.length) {
            res.status(400).json({ error: "Select at least one item to return." });
            return;
        }
        const order = await prisma.order.findUnique({
            where: { orderCode },
            include: { items: true },
        });
        // Same 404 for unknown order and wrong phone: don't leak order codes.
        const ownsOrder = Boolean(req.userId && order?.userId === req.userId);
        if (!order || (!ownsOrder && !phoneMatches(order.phone, phone))) {
            res.status(404).json({ error: "Order not found." });
            return;
        }
        if (order.status === "CANCELLED") {
            res.status(400).json({ error: "A cancelled order cannot be returned." });
            return;
        }
        // Items must belong to the order, qty capped at purchased qty
        // minus qty already claimed by earlier non-rejected returns, so
        // sequential requests can never return (or restock) more than
        // was bought.
        const previous = await prisma.returnRequest.findMany({
            where: { orderId: order.id, status: { not: "rejected" } },
            select: { items: true },
        });
        const previousLines = previous.flatMap((r) => Array.isArray(r.items) ? r.items : []);
        const alreadyReturned = (productId, variantId, size) => previousLines
            .filter((i) => i.productId === productId &&
            (!variantId || i.variantId === variantId) &&
            (!size || i.size === size))
            .reduce((s, i) => s + (intInRange(i.qty, 1, 99) ?? 0), 0);
        const requestedNow = new Map();
        const items = [];
        for (const raw of rawItems) {
            const productId = cleanText(raw?.productId ?? raw?.id, 100);
            const variantId = cleanText(raw?.variantId, 100) || null;
            const size = cleanText(raw?.size, 10).toUpperCase() || null;
            const qty = intInRange(raw?.qty, 1, 99);
            const exchangeSize = cleanText(raw?.exchangeSize, 10).toUpperCase() || null;
            const exchangeColour = cleanText(raw?.exchangeColour ?? raw?.exchangeColor, 80) || null;
            if (!productId || qty == null) {
                res.status(400).json({ error: "Invalid return item payload." });
                return;
            }
            const purchased = order.items
                .filter((i) => i.productId === productId &&
                (!variantId || i.variantId === variantId) &&
                (!size || i.size === size))
                .reduce((s, i) => s + i.qty, 0);
            if (purchased === 0) {
                res.status(400).json({ error: "That item is not part of this order." });
                return;
            }
            const lineKey = `${productId}:${variantId ?? ""}:${size ?? ""}`;
            const claimed = alreadyReturned(productId, variantId, size) +
                (requestedNow.get(lineKey) ?? 0);
            if (qty > purchased - claimed) {
                res.status(400).json({
                    error: claimed > 0
                        ? `You ordered ${purchased} of that item and ${claimed} is already in a return — return qty cannot be higher.`
                        : `You ordered ${purchased} of that item — return qty cannot be higher.`,
                });
                return;
            }
            requestedNow.set(lineKey, (requestedNow.get(lineKey) ?? 0) + qty);
            if (type === "exchange" && !exchangeSize && !exchangeColour) {
                res.status(400).json({ error: "For an exchange, tell us the size or colour you want instead." });
                return;
            }
            items.push({ productId, variantId, size, qty, exchangeSize, exchangeColour });
        }
        // One open request per order at a time (pending/approved/received).
        const open = await prisma.returnRequest.findFirst({
            where: { orderId: order.id, status: { in: ["pending", "approved", "received"] } },
            select: { id: true, status: true },
        });
        if (open) {
            res.status(409).json({
                error: "A return/exchange request for this order is already in progress.",
                returnRequest: open,
            });
            return;
        }
        const item = await prisma.returnRequest.create({
            data: {
                orderId: order.id,
                orderCode: order.orderCode,
                userId: req.userId ?? order.userId ?? null,
                customerName: order.customerName,
                phone: order.phone,
                email: email ?? order.email,
                type,
                reason,
                details,
                items: items,
                status: "pending",
            },
        });
        await notifyAdmin(`New ${type} request #${order.orderCode}`, `${order.customerName} · ${reason}`, "order", `/admin/returns/${item.id}`);
        res.status(201).json({ item, returnRequest: item });
    }
    catch (err) {
        console.error("POST /api/returns error:", err);
        res.status(500).json({ error: "Failed to create return request" });
    }
});
// GET /api/returns/mine — signed-in customer's requests
router.get("/mine", requireAuth, async (req, res) => {
    try {
        const items = await prisma.returnRequest.findMany({
            where: { userId: req.userId },
            orderBy: { createdAt: "desc" },
        });
        res.json({ items });
    }
    catch (err) {
        console.error("GET /api/returns/mine error:", err);
        res.status(500).json({ error: "Failed to load return requests" });
    }
});
// GET /api/returns?orderCode=FAB-123456&phone=01... — guest status lookup.
// Phone required (signed-in owner exempt); missing/wrong phone and
// unknown code all return the same generic 404.
router.get("/", orderLookupLimit, optionalAuth, async (req, res) => {
    try {
        const orderCode = cleanText(req.query.orderCode, 40).toUpperCase();
        const phone = cleanText(req.query.phone, 20);
        if (!orderCode) {
            res.status(400).json({ error: "Order code is required." });
            return;
        }
        const order = await prisma.order.findUnique({
            where: { orderCode }, select: { id: true, phone: true, userId: true },
        });
        const ownsOrder = Boolean(req.userId && order?.userId === req.userId);
        if (!order || (!ownsOrder && !phoneMatches(order.phone, phone))) {
            res.status(404).json({ error: "Order not found." });
            return;
        }
        const items = await prisma.returnRequest.findMany({
            where: { orderId: order.id },
            orderBy: { createdAt: "desc" },
        });
        res.json({ items });
    }
    catch (err) {
        console.error("GET /api/returns error:", err);
        res.status(500).json({ error: "Failed to load return requests" });
    }
});
export default router;
