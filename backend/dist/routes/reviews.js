import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { notifyAdmin } from "../lib/events.js";
import { optionalAuth } from "../middleware/auth.js";
import { reviewLimit } from "../middleware/security.js";
import { cleanLongText, cleanText, intInRange } from "../lib/validate.js";
const router = Router();
const publicReview = {
    id: true, customerName: true, productId: true, productName: true,
    rating: true, title: true, body: true, createdAt: true,
};
function ratingSummary(ratings) {
    const count = ratings.length;
    const average = count
        ? Math.round((ratings.reduce((s, r) => s + r, 0) / count) * 10) / 10
        : 0;
    return { count, average };
}
// GET /api/reviews?productId=hoodie&limit=20 — approved only, newest first
// GET /api/reviews/product/:productId — same, path form
async function listApproved(productId, limitRaw, res) {
    const limit = Math.min(100, Math.max(1, intInRange(limitRaw, 1, 100) ?? 20));
    // Reviews of an unpublished product stay hidden publicly too.
    if (productId) {
        const product = await prisma.product.findFirst({
            where: { id: productId, published: true },
            select: { id: true },
        });
        if (!product) {
            res.json({ items: [], summary: ratingSummary([]) });
            return;
        }
    }
    const where = {
        status: "approved",
        ...(productId ? { productId } : {}),
    };
    const [items, all] = await Promise.all([
        prisma.review.findMany({
            where, orderBy: { createdAt: "desc" }, take: limit, select: publicReview,
        }),
        prisma.review.findMany({ where, select: { rating: true } }),
    ]);
    res.json({ items, summary: ratingSummary(all.map((r) => r.rating)) });
}
router.get("/", async (req, res) => {
    try {
        await listApproved(cleanText(req.query.productId, 100), req.query.limit, res);
    }
    catch (err) {
        console.error("GET /api/reviews error:", err);
        res.status(500).json({ error: "Failed to load reviews" });
    }
});
router.get("/product/:productId", async (req, res) => {
    try {
        await listApproved(req.params.productId, req.query.limit, res);
    }
    catch (err) {
        console.error("GET /api/reviews/product/:productId error:", err);
        res.status(500).json({ error: "Failed to load reviews" });
    }
});
// POST /api/reviews {productId, name|customerName, rating 1-5, title?, body, orderCode?}
// Stored as status "pending" — admin approves via PATCH /api/admin/reviews/:id.
router.post("/", reviewLimit, optionalAuth, async (req, res) => {
    try {
        const productId = cleanText(req.body?.productId, 100);
        const customerName = cleanText(req.body?.customerName ?? req.body?.name, 120);
        const rating = intInRange(req.body?.rating, 1, 5);
        const title = cleanText(req.body?.title, 160) || null;
        const body = cleanLongText(req.body?.body, 2000);
        const orderCode = cleanText(req.body?.orderCode, 40).toUpperCase() || null;
        if (!productId) {
            res.status(400).json({ error: "Product is required." });
            return;
        }
        if (customerName.length < 2) {
            res.status(400).json({ error: "Please enter your name." });
            return;
        }
        if (rating == null) {
            res.status(400).json({ error: "Rating must be between 1 and 5." });
            return;
        }
        if (body.length < 3) {
            res.status(400).json({ error: "Please write a short review." });
            return;
        }
        const product = await prisma.product.findFirst({
            where: { id: productId, published: true },
            select: { id: true, name: true },
        });
        if (!product) {
            res.status(404).json({ error: "Product not found." });
            return;
        }
        // Optional order code: when supplied it must be a real order that
        // contains this product (keeps "verified buyer" claims honest).
        let verifiedOrder = false;
        if (orderCode) {
            const order = await prisma.order.findUnique({
                where: { orderCode },
                select: { id: true, items: { select: { productId: true } } },
            });
            if (!order || !order.items.some((i) => i.productId === productId)) {
                res.status(400).json({ error: "That order code does not match this product." });
                return;
            }
            verifiedOrder = true;
        }
        const review = await prisma.review.create({
            data: {
                customerName,
                productId: product.id,
                productName: product.name,
                rating,
                title,
                body,
                orderCode,
                status: "pending",
            },
            select: { ...publicReview, status: true },
        });
        await notifyAdmin(`New review for ${product.name}`, `${customerName} rated ${rating}/5${verifiedOrder ? " (verified order)" : ""} — waiting for approval.`, "review", "/admin/reviews?status=pending");
        res.status(201).json({
            review,
            verifiedOrder,
            message: "Thanks! Your review is waiting for approval.",
        });
    }
    catch (err) {
        console.error("POST /api/reviews error:", err);
        res.status(500).json({ error: "Failed to submit review" });
    }
});
export default router;
