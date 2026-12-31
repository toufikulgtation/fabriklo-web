import { Router } from "express";
import { ProductCategory } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { productWithVariants } from "../lib/variants.js";
import { cleanText, intInRange } from "../lib/validate.js";
const router = Router();
const variantInclude = {
    variants: { where: { active: true }, orderBy: [{ colour: "asc" }, { size: "asc" }] },
};
// Public catalogue: published products only. Unpublished (published=false)
// products are hidden from list/detail/stock/cart-check here and rejected
// at order creation; admins still see them via /api/admin/products.
//
// GET /api/products?category=&q=
// Each product carries variants[] (active), hasVariants, variantStock,
// productStock, colours[], availableSizes[]; `stock` = variant sum when
// variants exist, else the legacy product stock.
router.get("/", async (req, res) => {
    try {
        const category = typeof req.query.category === "string" ? req.query.category : undefined;
        const q = cleanText(req.query.q, 100);
        const validCategory = category && category in ProductCategory
            ? category
            : undefined;
        const products = await prisma.product.findMany({
            where: {
                published: true,
                ...(validCategory ? { cat: validCategory } : {}),
                ...(q
                    ? {
                        OR: [
                            { name: { contains: q, mode: "insensitive" } },
                            { desc: { contains: q, mode: "insensitive" } },
                            { colourName: { contains: q, mode: "insensitive" } },
                        ],
                    }
                    : {}),
            },
            include: variantInclude,
            orderBy: { createdAt: "asc" },
        });
        res.json({
            products: products.map((p) => ({
                ...productWithVariants(p),
                images: p.img ? [p.img] : [],
            })),
        });
    }
    catch (err) {
        console.error("GET /api/products error:", err);
        res.status(500).json({ error: "Failed to load products" });
    }
});
// GET /api/products/stock?ids=hoodie,tee
// -> { stock: {hoodie: 25}, variantStock: {<variantId>: 6},
//      variants: {hoodie: [{id, colour, size, sku, stock, price}]} }
router.get("/stock", async (req, res) => {
    try {
        const ids = typeof req.query.ids === "string" && req.query.ids.trim()
            ? req.query.ids.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50)
            : undefined;
        const products = await prisma.product.findMany({
            // Unpublished ids fall through to the stock:0 fill below.
            where: { published: true, ...(ids ? { id: { in: ids } } : {}) },
            include: variantInclude,
        });
        const stock = {};
        const variantStock = {};
        const variants = {};
        for (const raw of products) {
            const p = productWithVariants(raw);
            stock[p.id] = p.stock;
            variants[p.id] = p.variants.map((v) => {
                variantStock[v.id] = v.stock;
                return {
                    id: v.id, colour: v.colour, colourHex: v.colourHex, size: v.size,
                    sku: v.sku, stock: v.stock, price: v.effectivePrice,
                    comparePrice: v.effectiveComparePrice,
                };
            });
        }
        if (ids)
            for (const id of ids)
                if (!(id in stock)) {
                    stock[id] = 0;
                    variants[id] = [];
                }
        res.json({ stock, variantStock, variants });
    }
    catch (err) {
        console.error("GET /api/products/stock error:", err);
        res.status(500).json({ error: "Failed to load stock" });
    }
});
// POST /api/products/stock/check
// { items: [{id|productId, variantId?, size?, colour?, qty}] }
// Variant-aware: resolves variantId, else product+size(+colour); falls back
// to product stock only when the product has no active variants.
router.post("/stock/check", async (req, res) => {
    try {
        const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
        const wanted = new Map();
        for (const it of items) {
            const productId = cleanText(it?.productId ?? it?.id, 100);
            const variantId = cleanText(it?.variantId, 100) || null;
            const size = cleanText(it?.size, 10).toUpperCase() || null;
            const colour = cleanText(it?.colour ?? it?.color, 80) || null;
            const qty = intInRange(it?.qty, 1, 99);
            if (!productId || qty == null)
                continue;
            const key = variantId ?? `${productId}:${colour ?? ""}:${size ?? ""}`;
            const cur = wanted.get(key);
            if (cur)
                cur.qty += qty;
            else
                wanted.set(key, { productId, variantId, size, colour, qty });
        }
        const products = await prisma.product.findMany({
            // Unpublished = not found here, so cart-check lines come back ok:false.
            where: {
                published: true,
                id: { in: [...new Set([...wanted.values()].map((w) => w.productId))] },
            },
            include: variantInclude,
        });
        const byId = new Map(products.map((p) => [p.id, productWithVariants(p)]));
        const lines = [...wanted.values()].map((w) => {
            const p = byId.get(w.productId);
            let variant = null;
            if (p?.hasVariants) {
                variant =
                    p.variants.find((v) => w.variantId && v.id === w.variantId) ??
                        p.variants.find((v) => (!w.size || v.size === w.size) &&
                            (!w.colour || v.colour.toLowerCase() === w.colour.toLowerCase())) ??
                        null;
            }
            const stock = variant ? variant.stock : p && !p.hasVariants ? p.stock : 0;
            return {
                id: w.productId,
                productId: w.productId,
                variantId: variant?.id ?? w.variantId,
                size: variant?.size ?? w.size,
                colour: variant?.colour ?? w.colour,
                sku: variant?.sku ?? null,
                name: p?.name ?? w.productId,
                qty: w.qty,
                stock,
                ok: Boolean(p) && w.qty <= stock,
                outOfStock: stock === 0,
                variantMissing: Boolean(p?.hasVariants && !variant),
            };
        });
        res.json({
            ok: lines.every((l) => l.ok),
            lines,
            stock: Object.fromEntries([...byId.values()].map((p) => [p.id, p.stock])),
        });
    }
    catch (err) {
        console.error("POST /api/products/stock/check error:", err);
        res.status(500).json({ error: "Failed to check stock" });
    }
});
// GET /api/products/:id/variants — active variants for one product
router.get("/:id/variants", async (req, res) => {
    try {
        const product = await prisma.product.findFirst({
            where: { id: req.params.id, published: true },
            include: variantInclude,
        });
        if (!product) {
            res.status(404).json({ error: "Product not found" });
            return;
        }
        const view = productWithVariants(product);
        res.json({ variants: view.variants, hasVariants: view.hasVariants, stock: view.stock });
    }
    catch (err) {
        console.error("GET /api/products/:id/variants error:", err);
        res.status(500).json({ error: "Failed to load variants" });
    }
});
router.get("/:id", async (req, res) => {
    try {
        const product = await prisma.product.findFirst({
            where: { id: req.params.id, published: true },
            include: variantInclude,
        });
        if (!product) {
            res.status(404).json({ error: "Product not found" });
            return;
        }
        res.json({
            product: {
                ...productWithVariants(product),
                images: product.img ? [product.img] : [],
            },
        });
    }
    catch (err) {
        console.error("GET /api/products/:id error:", err);
        res.status(500).json({ error: "Failed to load product" });
    }
});
export default router;
