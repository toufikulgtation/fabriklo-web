import { Router } from "express";
import { OrderStatus, ProductCategory } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { emailOk, hashPassword, normalizePhone, phoneOk } from "../lib/auth.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { deleteStoredImage, processAndUploadImage, uploadProcessedBuffer } from "../lib/storage.js";
import { makeCutout } from "../lib/cutout.js";
import { addAdminClient, emitAdminEvent, removeAdminClient } from "../lib/events.js";
import { parseSizes, splitStock, variantSku, variantView } from "../lib/variants.js";
import { sendCampaignMail, smtpConfigured } from "../lib/mailer.js";
import { cleanLongText, cleanText, intInRange, optionalMoney } from "../lib/validate.js";
import { SETTINGS_DEFAULTS, isSettingsGroup, normalizeSettings, readSettings, } from "../lib/settings.js";
// Re-exported for compatibility; canonical definitions live in lib/settings.
export { SETTINGS_DEFAULTS };
// All admin routes: signed-in admin only.
const router = Router();
router.use(requireAuth, requireAdmin);
// Track last activity (best-effort, never blocks the request).
router.use((req, _res, next) => {
    if (req.userId) {
        void prisma.user
            .update({ where: { id: req.userId }, data: { lastActiveAt: new Date() } })
            .catch(() => undefined);
    }
    next();
});
// ---------- helpers ----------
const str = (v) => (typeof v === "string" ? v.trim() : "");
const optStr = (v) => str(v) || null;
const intOr = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
};
const boolOr = (v, fallback) => typeof v === "boolean" ? v : fallback;
function pageParams(req, defaultLimit = 20) {
    const page = Math.max(1, intOr(req.query.page, 1));
    const limit = Math.min(100, Math.max(1, intOr(req.query.limit, defaultLimit)));
    return { page, limit, skip: (page - 1) * limit };
}
const pages = (total, limit) => Math.max(1, Math.ceil(total / limit));
export function slugify(input) {
    return input
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80);
}
function fail(res, err, message) {
    const code = err?.code;
    if (code === "P2002") {
        res.status(409).json({ error: "That value is already in use." });
        return;
    }
    if (code === "P2025") {
        res.status(404).json({ error: "Not found." });
        return;
    }
    console.error("admin route error:", err);
    res.status(500).json({ error: message });
}
/** Best-effort audit trail; never fails the mutation it describes. */
async function audit(req, action, details = "") {
    try {
        let adminName = "Admin";
        if (req.userId) {
            const admin = await prisma.user.findUnique({
                where: { id: req.userId }, select: { name: true },
            });
            if (admin?.name)
                adminName = admin.name;
        }
        await prisma.auditLog.create({
            data: { adminId: req.userId ?? null, adminName, action, details },
        });
    }
    catch (err) {
        console.error("audit log failed:", err);
    }
}
async function notify(title, body, kind = "info", link) {
    try {
        const notification = await prisma.adminNotification.create({ data: { title, body, kind, link: link ?? null } });
        const unread = await prisma.adminNotification.count({ where: { read: false } });
        emitAdminEvent("notification", { notification, unread });
    }
    catch (err) {
        console.error("admin notification failed:", err);
    }
}
/** Stored unread rows + live derived alerts (pending orders / low stock). */
async function unreadCount() {
    const [stored, pending, lowStock] = await Promise.all([
        prisma.adminNotification.count({ where: { read: false } }),
        prisma.order.count({ where: { status: OrderStatus.PENDING } }),
        prisma.product.count({ where: { stock: { lte: 10 } } }),
    ]);
    return stored + (pending > 0 ? 1 : 0) + (lowStock > 0 ? 1 : 0);
}
const publicCustomer = {
    id: true, name: true, phone: true, email: true, role: true,
    phoneVerified: true, addressLabel: true, addressName: true,
    addressPhone: true, addressZone: true, address: true,
    createdAt: true, updatedAt: true,
};
// ---------- dashboard ----------
// GET /api/admin/stats
router.get("/stats", async (_req, res) => {
    try {
        const weekMs = 7 * 24 * 60 * 60 * 1000;
        const chartStart = new Date(Date.now() - 12 * weekMs);
        const [salesAgg, orders, customers, pending, lowStockProducts, recentOrders, delivered, cancelled, chartOrders, orderItems, pendingReturns, lowStockVariants] = await Promise.all([
            prisma.order.aggregate({
                where: { status: { not: OrderStatus.CANCELLED } },
                _sum: { total: true }, _count: { _all: true },
            }),
            prisma.order.count(),
            prisma.user.count({ where: { role: "customer" } }),
            prisma.order.count({ where: { status: OrderStatus.PENDING } }),
            prisma.product.findMany({
                where: { stock: { lte: 10 } }, orderBy: { stock: "asc" },
            }),
            prisma.order.findMany({
                orderBy: { createdAt: "desc" }, take: 6,
                include: { items: { include: { product: { select: { name: true, img: true } } } } },
            }),
            prisma.order.count({ where: { status: OrderStatus.DELIVERED } }),
            prisma.order.count({ where: { status: OrderStatus.CANCELLED } }),
            prisma.order.findMany({
                where: { createdAt: { gte: chartStart }, status: { not: OrderStatus.CANCELLED } },
                select: { total: true, createdAt: true },
            }),
            prisma.orderItem.findMany({
                where: { order: { status: { not: OrderStatus.CANCELLED } } },
                select: { qty: true, unitPrice: true, product: { select: { name: true } } },
            }),
            prisma.returnRequest.count({ where: { status: "pending" } }),
            prisma.productVariant.count({ where: { active: true, stock: { lte: 3 } } }),
        ]);
        const totalSales = salesAgg._sum.total ?? 0;
        const chart = new Array(12).fill(0);
        for (const o of chartOrders) {
            const idx = Math.min(11, Math.floor((o.createdAt.getTime() - chartStart.getTime()) / weekMs));
            if (idx >= 0)
                chart[idx] += o.total;
        }
        const byProduct = new Map();
        for (const item of orderItems) {
            const cur = byProduct.get(item.product.name) ??
                { name: item.product.name, units: 0, revenue: 0 };
            cur.units += item.qty;
            cur.revenue += item.qty * item.unitPrice;
            byProduct.set(item.product.name, cur);
        }
        const topProducts = [...byProduct.values()]
            .sort((a, b) => b.revenue - a.revenue).slice(0, 5);
        const pct = (n) => (orders > 0 ? Math.round((n / orders) * 1000) / 10 : 0);
        res.json({
            stats: { totalSales, orders, customers, pending, lowStock: lowStockProducts.length, pendingReturns, lowStockVariants },
            chart,
            recentOrders,
            lowStockProducts,
            topProducts,
            reports: {
                revenue: totalSales,
                avgOrder: salesAgg._count._all > 0
                    ? Math.round(totalSales / salesAgg._count._all) : 0,
                // Honest simple ratios (no visitor analytics exists yet):
                // conversion = delivered / all orders, returnRate = cancelled / all orders.
                conversion: pct(delivered),
                returnRate: pct(cancelled),
            },
        });
    }
    catch (err) {
        fail(res, err, "Failed to load dashboard stats.");
    }
});
// ---------- products ----------
function productData(body, partial) {
    const data = {};
    const set = (key, value) => {
        if (!partial || body[key] !== undefined)
            data[key] = value;
    };
    set("name", str(body.name));
    set("short", str(body.short) || str(body.name));
    set("cat", str(body.cat));
    set("price", intOr(body.price, NaN));
    set("comparePrice", body.comparePrice == null || body.comparePrice === ""
        ? null : intOr(body.comparePrice, NaN));
    set("img", str(body.img));
    set("desc", str(body.desc));
    set("colourName", str(body.colourName));
    set("colourHex", str(body.colourHex) || "#171544");
    set("backTint", optStr(body.backTint));
    set("glbUrl", optStr(body.glbUrl));
    set("stock", Math.max(0, intOr(body.stock, 25)));
    set("featured", boolOr(body.featured, false));
    set("published", boolOr(body.published, true));
    set("sizes", str(body.sizes) || "S,M,L,XL");
    set("sku", optStr(body.sku));
    return data;
}
function validateProduct(data, partial) {
    if ((!partial || data.name !== undefined) && !str(data.name))
        return "Product name is required.";
    if ((!partial || data.cat !== undefined) &&
        !(str(data.cat) in ProductCategory)) {
        return `Category must be one of: ${Object.values(ProductCategory).join(", ")}.`;
    }
    if ((!partial || data.price !== undefined) &&
        (!Number.isFinite(data.price) || data.price < 0)) {
        return "Price must be a number of 0 or more.";
    }
    if (data.comparePrice != null && !Number.isFinite(data.comparePrice)) {
        return "Compare price must be a number.";
    }
    return null;
}
// GET /api/admin/products?q&cat&page&limit
router.get("/products", async (req, res) => {
    try {
        const q = str(req.query.q);
        const cat = str(req.query.cat);
        const { page, limit, skip } = pageParams(req);
        const where = {
            ...(cat && cat in ProductCategory ? { cat: cat } : {}),
            ...(q ? { OR: [
                    { name: { contains: q, mode: "insensitive" } },
                    { id: { contains: q, mode: "insensitive" } },
                    { sku: { contains: q, mode: "insensitive" } },
                    { colourName: { contains: q, mode: "insensitive" } },
                ] } : {}),
        };
        const [items, total] = await Promise.all([
            prisma.product.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: limit }),
            prisma.product.count({ where }),
        ]);
        res.json({ items, total, page, pages: pages(total, limit) });
    }
    catch (err) {
        fail(res, err, "Failed to load products.");
    }
});
// POST /api/admin/products
router.post("/products", async (req, res) => {
    try {
        const data = productData(req.body ?? {}, false);
        const invalid = validateProduct(data, false);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        const id = slugify(str(req.body?.id) || str(data.name));
        if (!id) {
            res.status(400).json({ error: "Could not build a product id from the name." });
            return;
        }
        if (await prisma.product.findUnique({ where: { id } })) {
            res.status(409).json({ error: `A product with id "${id}" already exists.` });
            return;
        }
        const product = await prisma.product.create({
            data: { id, ...data },
        });
        await audit(req, "product.create", `${product.name} (${product.id})`);
        res.status(201).json({ item: product });
    }
    catch (err) {
        fail(res, err, "Failed to create product.");
    }
});
// GET /api/admin/products/:id
router.get("/products/:id", async (req, res) => {
    try {
        const item = await prisma.product.findUnique({ where: { id: req.params.id } });
        if (!item) {
            res.status(404).json({ error: "Product not found." });
            return;
        }
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to load product.");
    }
});
// PATCH /api/admin/products/:id
router.patch("/products/:id", async (req, res) => {
    try {
        const data = productData(req.body ?? {}, true);
        const invalid = validateProduct(data, true);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        const item = await prisma.product.update({
            where: { id: req.params.id }, data: data,
        });
        await audit(req, "product.update", `${item.name} (${item.id})`);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to update product.");
    }
});
// DELETE /api/admin/products/:id
router.delete("/products/:id", async (req, res) => {
    try {
        const item = await prisma.product.findUnique({ where: { id: req.params.id } });
        if (!item) {
            res.status(404).json({ error: "Product not found." });
            return;
        }
        const ordered = await prisma.orderItem.count({ where: { productId: item.id } });
        if (ordered > 0) {
            res.status(409).json({
                error: "This product has orders and cannot be deleted. Unpublish it instead (published: false).",
            });
            return;
        }
        await prisma.product.delete({ where: { id: item.id } });
        await audit(req, "product.delete", `${item.name} (${item.id})`);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to delete product.");
    }
});
// ---------- categories ----------
// GET /api/admin/categories — productCount matched from Product.cat by name.
// "Bottoms & More" counts Bottoms, "New Mood" counts featured products.
router.get("/categories", async (_req, res) => {
    try {
        const [categories, grouped, featured] = await Promise.all([
            prisma.category.findMany({ orderBy: [{ sort: "asc" }, { createdAt: "asc" }] }),
            prisma.product.groupBy({ by: ["cat"], _count: { _all: true } }),
            prisma.product.count({ where: { featured: true } }),
        ]);
        const counts = new Map(grouped.map((g) => [g.cat, g._count._all]));
        const items = categories.map((c) => {
            const firstWord = c.name.split(/[^A-Za-z]+/).filter(Boolean)[0] ?? "";
            const key = firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase();
            const productCount = key in ProductCategory
                ? counts.get(key) ?? 0
                : c.slug === "new-mood" ? featured : 0;
            return { ...c, productCount };
        });
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to load categories.");
    }
});
// POST /api/admin/categories {name, slug?, visible?, sort?}
router.post("/categories", async (req, res) => {
    try {
        const name = str(req.body?.name);
        if (!name) {
            res.status(400).json({ error: "Category name is required." });
            return;
        }
        const slug = slugify(str(req.body?.slug) || name);
        if (!slug) {
            res.status(400).json({ error: "Could not build a slug from the name." });
            return;
        }
        const item = await prisma.category.create({
            data: {
                name, slug,
                visible: boolOr(req.body?.visible, true),
                sort: intOr(req.body?.sort, 0),
            },
        });
        await audit(req, "category.create", `${item.name} (${item.slug})`);
        res.status(201).json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to create category.");
    }
});
// PATCH /api/admin/categories/:id
router.patch("/categories/:id", async (req, res) => {
    try {
        const data = {};
        if (req.body?.name !== undefined) {
            if (!str(req.body.name)) {
                res.status(400).json({ error: "Category name is required." });
                return;
            }
            data.name = str(req.body.name);
        }
        if (req.body?.slug !== undefined) {
            const slug = slugify(str(req.body.slug));
            if (!slug) {
                res.status(400).json({ error: "Invalid slug." });
                return;
            }
            data.slug = slug;
        }
        if (req.body?.visible !== undefined)
            data.visible = boolOr(req.body.visible, true);
        if (req.body?.sort !== undefined)
            data.sort = intOr(req.body.sort, 0);
        const item = await prisma.category.update({ where: { id: req.params.id }, data: data });
        await audit(req, "category.update", `${item.name} (${item.slug})`);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to update category.");
    }
});
// DELETE /api/admin/categories/:id
router.delete("/categories/:id", async (req, res) => {
    try {
        const item = await prisma.category.delete({ where: { id: req.params.id } });
        await audit(req, "category.delete", `${item.name} (${item.slug})`);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to delete category.");
    }
});
// ---------- orders ----------
const orderInclude = {
    items: { include: { product: { select: { name: true, img: true } } } },
};
// GET /api/admin/orders?q&status&page&limit
router.get("/orders", async (req, res) => {
    try {
        const q = str(req.query.q);
        const status = str(req.query.status).toUpperCase();
        const { page, limit, skip } = pageParams(req);
        const where = {
            ...(status && status in OrderStatus ? { status: status } : {}),
            ...(q ? { OR: [
                    { orderCode: { contains: q, mode: "insensitive" } },
                    { customerName: { contains: q, mode: "insensitive" } },
                    { phone: { contains: q } },
                    { email: { contains: q, mode: "insensitive" } },
                ] } : {}),
        };
        const [items, total] = await Promise.all([
            prisma.order.findMany({
                where, orderBy: { createdAt: "desc" }, skip, take: limit, include: orderInclude,
            }),
            prisma.order.count({ where }),
        ]);
        res.json({ items, total, page, pages: pages(total, limit) });
    }
    catch (err) {
        fail(res, err, "Failed to load orders.");
    }
});
// GET /api/admin/orders/:id — matches internal id OR public orderCode
router.get("/orders/:id", async (req, res) => {
    try {
        const item = await prisma.order.findFirst({
            where: { OR: [{ id: req.params.id }, { orderCode: req.params.id }] },
            include: orderInclude,
        });
        if (!item) {
            res.status(404).json({ error: "Order not found." });
            return;
        }
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to load order.");
    }
});
// PATCH /api/admin/orders/:id/status {status}
// Cancel-restock is idempotent and exactly-once: the CANCELLED
// transition and Order.restocked=true are claimed atomically in one
// transaction (updateMany guarded on the previous status +
// restocked=false), and stock is restored inside that same
// transaction. Repeating the cancel, or two admins cancelling at
// once, can never restock twice. Restock mirrors order creation:
// variant lines restore variant stock, non-variant lines restore
// product stock (never both, so totals stay consistent).
// CANCELLED is terminal; a DELIVERED order cannot be cancelled
// (use the return flow so goods come back before restocking).
router.patch("/orders/:id/status", async (req, res) => {
    try {
        const status = str(req.body?.status).toUpperCase();
        if (!(status in OrderStatus)) {
            res.status(400).json({
                error: `Status must be one of: ${Object.values(OrderStatus).join(", ")}.`,
            });
            return;
        }
        const existing = await prisma.order.findFirst({
            where: { OR: [{ id: req.params.id }, { orderCode: req.params.id }] },
            select: {
                id: true, orderCode: true, status: true, restocked: true,
                items: { select: { productId: true, variantId: true, qty: true } },
            },
        });
        if (!existing) {
            res.status(404).json({ error: "Order not found." });
            return;
        }
        // Idempotent repeat: already in the target status -> no-op success.
        if (existing.status === status) {
            const item = await prisma.order.findUnique({
                where: { id: existing.id }, include: orderInclude,
            });
            res.json({ item, restockedNow: false });
            return;
        }
        if (existing.status === OrderStatus.CANCELLED) {
            res.status(409).json({
                error: "A cancelled order cannot change status. Create a new order instead.",
            });
            return;
        }
        if (status === OrderStatus.CANCELLED &&
            existing.status === OrderStatus.DELIVERED) {
            res.status(409).json({
                error: "A delivered order cannot be cancelled. Use the return flow instead.",
            });
            return;
        }
        const cancelling = status === OrderStatus.CANCELLED;
        let restockedNow = false;
        const item = await prisma.$transaction(async (tx) => {
            // Atomic claim: only the request that still sees the old status
            // (and, for cancel, restocked=false) performs the transition.
            const claim = await tx.order.updateMany({
                where: {
                    id: existing.id,
                    status: existing.status,
                    ...(cancelling ? { restocked: false } : {}),
                },
                data: {
                    status: status,
                    ...(cancelling ? { restocked: true } : {}),
                },
            });
            if (claim.count !== 1)
                throw new Error("ORDER_STATUS_CONFLICT");
            if (cancelling) {
                restockedNow = true;
                const byVariant = new Map();
                const byProduct = new Map();
                for (const line of existing.items) {
                    if (line.qty <= 0)
                        continue;
                    if (line.variantId) {
                        byVariant.set(line.variantId, (byVariant.get(line.variantId) ?? 0) + line.qty);
                    }
                    else {
                        byProduct.set(line.productId, (byProduct.get(line.productId) ?? 0) + line.qty);
                    }
                }
                for (const [variantId, qty] of byVariant) {
                    await tx.productVariant.updateMany({
                        where: { id: variantId }, data: { stock: { increment: qty } },
                    });
                }
                for (const [productId, qty] of byProduct) {
                    await tx.product.updateMany({
                        where: { id: productId }, data: { stock: { increment: qty } },
                    });
                }
            }
            return tx.order.findUniqueOrThrow({
                where: { id: existing.id }, include: orderInclude,
            });
        });
        await notify(`Order ${item.orderCode} ${status.toLowerCase()}`, `Order ${item.orderCode} moved from ${existing.status} to ${status}${restockedNow ? " (stock restored)" : ""}.`, "order", `/admin/orders/${item.id}`);
        await audit(req, "order.status", `${item.orderCode}: ${existing.status} -> ${status}${restockedNow ? " +restock" : ""}`);
        res.json({ item, restockedNow });
    }
    catch (err) {
        if (err instanceof Error && err.message === "ORDER_STATUS_CONFLICT") {
            res.status(409).json({
                error: "Order status was just changed by someone else. Refresh and try again.",
            });
            return;
        }
        fail(res, err, "Failed to update order status.");
    }
});
// ---------- customers ----------
// GET /api/admin/customers?q&page&limit
router.get("/customers", async (req, res) => {
    try {
        const q = str(req.query.q);
        const { page, limit, skip } = pageParams(req);
        const where = {
            role: "customer",
            ...(q ? { OR: [
                    { name: { contains: q, mode: "insensitive" } },
                    { phone: { contains: q } },
                    { email: { contains: q, mode: "insensitive" } },
                ] } : {}),
        };
        const [users, total] = await Promise.all([
            prisma.user.findMany({
                where, orderBy: { createdAt: "desc" }, skip, take: limit, select: publicCustomer,
            }),
            prisma.user.count({ where }),
        ]);
        const grouped = await prisma.order.groupBy({
            by: ["userId"],
            where: { userId: { in: users.map((u) => u.id) }, status: { not: OrderStatus.CANCELLED } },
            _count: { _all: true }, _sum: { total: true },
        });
        const byUser = new Map(grouped.map((g) => [g.userId, g]));
        const items = users.map((u) => ({
            ...u,
            orderCount: byUser.get(u.id)?._count._all ?? 0,
            totalSpent: byUser.get(u.id)?._sum.total ?? 0,
        }));
        res.json({ items, total, page, pages: pages(total, limit) });
    }
    catch (err) {
        fail(res, err, "Failed to load customers.");
    }
});
// GET /api/admin/customers/:id
router.get("/customers/:id", async (req, res) => {
    try {
        const customer = await prisma.user.findUnique({
            where: { id: req.params.id }, select: publicCustomer,
        });
        if (!customer) {
            res.status(404).json({ error: "Customer not found." });
            return;
        }
        const orders = await prisma.order.findMany({
            where: { userId: customer.id },
            orderBy: { createdAt: "desc" }, include: orderInclude,
        });
        res.json({ customer, orders });
    }
    catch (err) {
        fail(res, err, "Failed to load customer.");
    }
});
// ---------- inventory ----------
// GET /api/admin/inventory?q
router.get("/inventory", async (req, res) => {
    try {
        const q = str(req.query.q);
        const rows = await prisma.product.findMany({
            where: q ? { OR: [
                    { name: { contains: q, mode: "insensitive" } },
                    { id: { contains: q, mode: "insensitive" } },
                    { sku: { contains: q, mode: "insensitive" } },
                    { variants: { some: { sku: { contains: q, mode: "insensitive" } } } },
                ] } : {},
            include: { variants: { orderBy: [{ colour: "asc" }, { size: "asc" }] } },
            orderBy: [{ stock: "asc" }, { name: "asc" }],
        });
        const items = rows.map((row) => ({
            ...row,
            variants: row.variants.map((v) => variantView(v, row)),
            variantStock: row.variants.filter((v) => v.active)
                .reduce((sum, v) => sum + Math.max(0, v.stock), 0),
        }));
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to load inventory.");
    }
});
// PATCH /api/admin/inventory/:id {stock}
router.patch("/inventory/:id", async (req, res) => {
    try {
        const stock = Number(req.body?.stock);
        if (!Number.isFinite(stock) || stock < 0) {
            res.status(400).json({ error: "Stock must be a number of 0 or more." });
            return;
        }
        const item = await prisma.product.update({
            where: { id: req.params.id }, data: { stock: Math.trunc(stock) },
        });
        await audit(req, "inventory.update", `${item.name} (${item.id}) stock=${item.stock}`);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to update stock.");
    }
});
// ---------- coupons ----------
const COUPON_TYPES = ["percent", "fixed", "freeship"];
function couponData(body, partial) {
    const data = {};
    if (!partial || body.code !== undefined)
        data.code = str(body.code).toUpperCase();
    if (!partial || body.type !== undefined)
        data.type = str(body.type) || "percent";
    if (!partial || body.value !== undefined)
        data.value = intOr(body.value, NaN);
    if (!partial || body.expiresAt !== undefined) {
        data.expiresAt = body.expiresAt ? new Date(String(body.expiresAt)) : null;
    }
    if (!partial || body.startsAt !== undefined) {
        data.startsAt = body.startsAt ? new Date(String(body.startsAt)) : null;
    }
    if (!partial || body.minSpend !== undefined) {
        data.minSpend = Math.max(0, intOr(body.minSpend, 0));
    }
    if (!partial || body.usageLimit !== undefined) {
        data.usageLimit = body.usageLimit == null || body.usageLimit === ""
            ? null : intOr(body.usageLimit, NaN);
    }
    if (!partial || body.active !== undefined)
        data.active = boolOr(body.active, true);
    return data;
}
function validateCoupon(data, partial) {
    if ((!partial || data.code !== undefined) && !str(data.code))
        return "Coupon code is required.";
    if (data.type !== undefined && !COUPON_TYPES.includes(data.type)) {
        return `Coupon type must be one of: ${COUPON_TYPES.join(", ")}.`;
    }
    if ((!partial || data.value !== undefined) &&
        (!Number.isFinite(data.value) || data.value < 0)) {
        return "Coupon value must be a number of 0 or more.";
    }
    if (data.type === "percent" && Number.isFinite(data.value) &&
        data.value > 100) {
        return "Percent coupon value cannot exceed 100.";
    }
    if (data.expiresAt instanceof Date && Number.isNaN(data.expiresAt.getTime())) {
        return "Invalid expiry date.";
    }
    if (data.startsAt instanceof Date && Number.isNaN(data.startsAt.getTime())) {
        return "Invalid start date.";
    }
    if (data.minSpend !== undefined &&
        (!Number.isFinite(data.minSpend) || data.minSpend < 0)) {
        return "Minimum spend must be a number of 0 or more.";
    }
    if (data.usageLimit != null &&
        (!Number.isFinite(data.usageLimit) || data.usageLimit < 1)) {
        return "Usage limit must be at least 1, or empty for unlimited.";
    }
    return null;
}
// GET /api/admin/coupons
router.get("/coupons", async (_req, res) => {
    try {
        const items = await prisma.coupon.findMany({ orderBy: { createdAt: "desc" } });
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to load coupons.");
    }
});
// POST /api/admin/coupons
router.post("/coupons", async (req, res) => {
    try {
        const data = couponData(req.body ?? {}, false);
        const invalid = validateCoupon(data, false);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        const item = await prisma.coupon.create({ data: data });
        await audit(req, "coupon.create", item.code);
        res.status(201).json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to create coupon.");
    }
});
// PATCH /api/admin/coupons/:id
router.patch("/coupons/:id", async (req, res) => {
    try {
        const data = couponData(req.body ?? {}, true);
        const invalid = validateCoupon(data, true);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        const item = await prisma.coupon.update({ where: { id: req.params.id }, data: data });
        await audit(req, "coupon.update", item.code);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to update coupon.");
    }
});
// DELETE /api/admin/coupons/:id
router.delete("/coupons/:id", async (req, res) => {
    try {
        const item = await prisma.coupon.delete({ where: { id: req.params.id } });
        await audit(req, "coupon.delete", item.code);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to delete coupon.");
    }
});
// ---------- reviews ----------
const REVIEW_STATUSES = ["pending", "approved", "hidden"];
// GET /api/admin/reviews?status
router.get("/reviews", async (req, res) => {
    try {
        const status = str(req.query.status).toLowerCase();
        const items = await prisma.review.findMany({
            where: REVIEW_STATUSES.includes(status) ? { status } : {},
            orderBy: { createdAt: "desc" },
        });
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to load reviews.");
    }
});
// PATCH /api/admin/reviews/:id {status}
router.patch("/reviews/:id", async (req, res) => {
    try {
        const status = str(req.body?.status).toLowerCase();
        if (!REVIEW_STATUSES.includes(status)) {
            res.status(400).json({ error: `Status must be one of: ${REVIEW_STATUSES.join(", ")}.` });
            return;
        }
        const item = await prisma.review.update({ where: { id: req.params.id }, data: { status } });
        await audit(req, "review.status", `${item.customerName} / ${item.productName}: ${status}`);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to update review.");
    }
});
// DELETE /api/admin/reviews/:id
router.delete("/reviews/:id", async (req, res) => {
    try {
        const item = await prisma.review.delete({ where: { id: req.params.id } });
        await audit(req, "review.delete", `${item.customerName} / ${item.productName}`);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to delete review.");
    }
});
// ---------- blog ----------
const BLOG_STATUSES = ["draft", "published"];
function blogData(body, partial) {
    const data = {};
    if (!partial || body.title !== undefined)
        data.title = str(body.title);
    if (!partial || body.slug !== undefined || body.title !== undefined) {
        data.slug = slugify(str(body.slug) || str(body.title));
    }
    if (!partial || body.category !== undefined)
        data.category = str(body.category) || "Styling";
    if (!partial || body.cover !== undefined)
        data.cover = str(body.cover);
    if (!partial || body.content !== undefined)
        data.content = str(body.content);
    if (!partial || body.tags !== undefined) {
        data.tags = Array.isArray(body.tags)
            ? body.tags.map((t) => str(t)).filter(Boolean).join(",")
            : str(body.tags);
    }
    if (!partial || body.status !== undefined)
        data.status = str(body.status) || "draft";
    return data;
}
function validateBlog(data, partial) {
    if ((!partial || data.title !== undefined) && !str(data.title))
        return "Post title is required.";
    if (data.slug !== undefined && !str(data.slug))
        return "Could not build a slug from the title.";
    if (data.status !== undefined && !BLOG_STATUSES.includes(data.status)) {
        return `Status must be one of: ${BLOG_STATUSES.join(", ")}.`;
    }
    return null;
}
// GET /api/admin/blog
router.get("/blog", async (_req, res) => {
    try {
        const items = await prisma.blogPost.findMany({ orderBy: { createdAt: "desc" } });
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to load blog posts.");
    }
});
// POST /api/admin/blog
router.post("/blog", async (req, res) => {
    try {
        const data = blogData(req.body ?? {}, false);
        const invalid = validateBlog(data, false);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        const item = await prisma.blogPost.create({ data: data });
        await audit(req, "blog.create", `${item.title} (${item.slug})`);
        res.status(201).json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to create blog post.");
    }
});
// GET /api/admin/blog/:id — matches id OR slug
router.get("/blog/:id", async (req, res) => {
    try {
        const item = await prisma.blogPost.findFirst({
            where: { OR: [{ id: req.params.id }, { slug: req.params.id }] },
        });
        if (!item) {
            res.status(404).json({ error: "Blog post not found." });
            return;
        }
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to load blog post.");
    }
});
// PATCH /api/admin/blog/:id
router.patch("/blog/:id", async (req, res) => {
    try {
        const existing = await prisma.blogPost.findFirst({
            where: { OR: [{ id: req.params.id }, { slug: req.params.id }] },
            select: { id: true },
        });
        if (!existing) {
            res.status(404).json({ error: "Blog post not found." });
            return;
        }
        const data = blogData(req.body ?? {}, true);
        // Don't silently re-slug a published post when only the title changes.
        if (req.body?.slug === undefined)
            delete data.slug;
        const invalid = validateBlog(data, true);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        const item = await prisma.blogPost.update({ where: { id: existing.id }, data: data });
        await audit(req, "blog.update", `${item.title} (${item.slug})`);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to update blog post.");
    }
});
// DELETE /api/admin/blog/:id
router.delete("/blog/:id", async (req, res) => {
    try {
        const existing = await prisma.blogPost.findFirst({
            where: { OR: [{ id: req.params.id }, { slug: req.params.id }] },
            select: { id: true, title: true, slug: true },
        });
        if (!existing) {
            res.status(404).json({ error: "Blog post not found." });
            return;
        }
        await prisma.blogPost.delete({ where: { id: existing.id } });
        await audit(req, "blog.delete", `${existing.title} (${existing.slug})`);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to delete blog post.");
    }
});
// ---------- media ----------
// Lookbook images shipped with the frontend (frontend/lib/catalog.ts).
const LOOKBOOK_MEDIA = [
    { name: "Signal Red", url: "/images/sneakers-48d81c.jpg" },
    { name: "Look 01", url: "/images/fabriklo-asset-5ac290.png" },
    { name: "Midnight", url: "/images/layers-c8185c.jpg" },
    { name: "Look 02", url: "/images/sneakers-f29fa8.png" },
    { name: "Mint Mood", url: "/images/new-mood-ae642a.jpg" },
    { name: "Look 03", url: "/images/tote-7df03c.png" },
    { name: "Forest Layer", url: "/images/bottoms-more-ef639e.jpg" },
];
// GET /api/admin/media — stored assets + product images + lookbook images
router.get("/media", async (_req, res) => {
    try {
        const [assets, products] = await Promise.all([
            prisma.mediaAsset.findMany({ orderBy: { createdAt: "desc" } }),
            prisma.product.findMany({ select: { id: true, name: true, img: true, createdAt: true } }),
        ]);
        const items = [
            ...assets.map((a) => ({ ...a, source: "upload" })),
            ...products.filter((p) => p.img).map((p) => ({
                id: `product-${p.id}`, name: p.name, url: p.img,
                kind: "Products", size: "", createdAt: p.createdAt, source: "product",
            })),
            ...LOOKBOOK_MEDIA.map((m, i) => ({
                id: `lookbook-${i}`, name: m.name, url: m.url,
                kind: "Lookbook", size: "", createdAt: null, source: "lookbook",
            })),
        ];
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to load media.");
    }
});
// POST /api/admin/media/upload {name, kind?, dataUrl, cutout?}
// Client sends a (pre-compressed) data URL; server re-compresses with sharp
// (max 1600px WebP q80 + 600px thumb) and uploads to Supabase Storage.
// cutout=true (body flag or ?cutout=true) additionally runs the auto
// background-removal pipeline (lib/cutout.ts): the response then carries
// originalUrl + cutoutUrl + method + warning, top-level url prefers the
// cutout, and both images are saved as MediaAsset rows. If no believable
// cutout can be made, cutoutUrl is null, method "none", warning explains
// why, and the original is kept — a cutout is never faked.
router.post("/media/upload", async (req, res) => {
    try {
        const name = str(req.body?.name) || "image";
        const kind = str(req.body?.kind) || "Products";
        const dataUrl = typeof req.body?.dataUrl === "string" ? req.body.dataUrl : "";
        const match = /^data:(image\/(?:png|jpe?g|webp|gif|avif));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
        if (!match) {
            res.status(400).json({ error: "Send an image as a base64 data URL (png, jpg, webp, gif or avif)." });
            return;
        }
        const buffer = Buffer.from(match[2], "base64");
        if (buffer.length === 0) {
            res.status(400).json({ error: "Empty image." });
            return;
        }
        if (buffer.length > 10 * 1024 * 1024) {
            res.status(413).json({ error: "Image is over 10 MB. Compress it and try again." });
            return;
        }
        const processed = await processAndUploadImage(buffer, name, kind);
        const item = await prisma.mediaAsset.create({
            data: { name, url: processed.url, kind, size: `${processed.sizeKb} KB` },
        });
        const cutoutRequested = req.body?.cutout === true || req.body?.cutout === "true" ||
            req.query.cutout === "true";
        let cutout = null;
        if (cutoutRequested) {
            const result = await makeCutout(buffer);
            if (result.buffer) {
                const uploaded = await uploadProcessedBuffer(result.buffer, `${name}-cutout`, kind);
                const cutoutItem = await prisma.mediaAsset.create({
                    data: {
                        name: `${name} (cutout)`, url: uploaded.url, kind,
                        size: `${uploaded.sizeKb} KB`,
                    },
                });
                cutout = {
                    requested: true,
                    originalUrl: processed.url,
                    cutoutUrl: uploaded.url,
                    method: result.method,
                    warning: result.warning ?? uploaded.warning ?? null,
                    width: result.width,
                    height: result.height,
                    sizeKb: uploaded.sizeKb,
                    transparentRatio: result.transparentRatio,
                    item: { ...cutoutItem, source: "upload" },
                };
            }
            else {
                cutout = {
                    requested: true,
                    originalUrl: processed.url,
                    cutoutUrl: null,
                    method: result.method,
                    warning: result.warning,
                    width: null,
                    height: null,
                    sizeKb: null,
                    transparentRatio: result.transparentRatio,
                    item: null,
                };
            }
        }
        await audit(req, "media.upload", `${item.name} (${item.kind}, ${processed.sizeKb} KB, ${processed.storage}` +
            (cutout ? `, cutout: ${cutout.method}` : "") + ")");
        res.status(201).json({
            item: { ...item, source: "upload", thumbUrl: processed.thumbUrl },
            // Prefer the transparent cutout when one was made; originalUrl
            // always points at the untouched upload for before/after preview.
            url: cutout?.cutoutUrl ?? processed.url,
            originalUrl: processed.url,
            cutoutUrl: cutout?.cutoutUrl ?? null,
            cutout,
            thumbUrl: processed.thumbUrl,
            sizeKb: processed.sizeKb,
            originalKb: processed.originalKb,
            storage: processed.storage,
            warning: cutout?.warning ?? processed.warning ?? null,
        });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.startsWith("Supabase upload failed")) {
            res.status(502).json({ error: `${msg}. Check the bucket exists and is public.` });
            return;
        }
        fail(res, err, "Failed to upload image.");
    }
});
// POST /api/admin/media {name, url, kind?, size?}
router.post("/media", async (req, res) => {
    try {
        const name = str(req.body?.name);
        const url = str(req.body?.url);
        if (!name || !url) {
            res.status(400).json({ error: "Media name and url are required." });
            return;
        }
        const item = await prisma.mediaAsset.create({
            data: { name, url, kind: str(req.body?.kind) || "Products", size: str(req.body?.size) },
        });
        await audit(req, "media.create", `${item.name} (${item.kind})`);
        res.status(201).json({ item: { ...item, source: "upload" } });
    }
    catch (err) {
        fail(res, err, "Failed to add media.");
    }
});
// DELETE /api/admin/media/:id — only stored MediaAsset rows can be deleted
router.delete("/media/:id", async (req, res) => {
    try {
        if (req.params.id.startsWith("product-") || req.params.id.startsWith("lookbook-")) {
            res.status(400).json({
                error: "Product and lookbook images are managed from their product/frontend, not deleted here.",
            });
            return;
        }
        const item = await prisma.mediaAsset.delete({ where: { id: req.params.id } });
        await deleteStoredImage(item.url);
        await audit(req, "media.delete", `${item.name} (${item.kind})`);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to delete media.");
    }
});
// ---------- newsletter ----------
// GET /api/admin/newsletter/export.csv (declared before /newsletter/:id)
router.get("/newsletter/export.csv", async (_req, res) => {
    try {
        const rows = await prisma.newsletterSubscriber.findMany({ orderBy: { createdAt: "asc" } });
        const csvCell = (v) => `"${v.replace(/"/g, '""')}"`;
        const csv = [
            "email,createdAt",
            ...rows.map((r) => `${csvCell(r.email)},${csvCell(r.createdAt.toISOString())}`),
        ].join("\n") + "\n";
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="newsletter-subscribers.csv"');
        res.send(csv);
    }
    catch (err) {
        fail(res, err, "Failed to export newsletter subscribers.");
    }
});
// GET /api/admin/newsletter?q&page&limit
router.get("/newsletter", async (req, res) => {
    try {
        const q = str(req.query.q);
        const { page, limit, skip } = pageParams(req);
        const where = q ? { email: { contains: q, mode: "insensitive" } } : {};
        const [items, total] = await Promise.all([
            prisma.newsletterSubscriber.findMany({
                where, orderBy: { createdAt: "desc" }, skip, take: limit,
            }),
            prisma.newsletterSubscriber.count({ where }),
        ]);
        res.json({ items, total, page, pages: pages(total, limit) });
    }
    catch (err) {
        fail(res, err, "Failed to load newsletter subscribers.");
    }
});
// DELETE /api/admin/newsletter/:id
router.delete("/newsletter/:id", async (req, res) => {
    try {
        const item = await prisma.newsletterSubscriber.delete({ where: { id: req.params.id } });
        await audit(req, "newsletter.delete", item.email);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to delete subscriber.");
    }
});
// ---------- settings ----------
// Defaults/normalization/reading live in lib/settings.ts, shared with
// GET /api/settings/public and order creation so admin, checkout UI and
// checkout enforcement can never drift apart.
// GET /api/admin/settings/:group (delivery|payment|store)
router.get("/settings/:group", async (req, res) => {
    try {
        const group = req.params.group;
        if (!isSettingsGroup(group)) {
            res.status(404).json({ error: "Unknown settings group." });
            return;
        }
        res.json({ values: await readSettings(group) });
    }
    catch (err) {
        fail(res, err, "Failed to load settings.");
    }
});
// PUT /api/admin/settings/:group {values}
router.put("/settings/:group", async (req, res) => {
    try {
        const group = req.params.group;
        if (!isSettingsGroup(group)) {
            res.status(404).json({ error: "Unknown settings group." });
            return;
        }
        const incoming = req.body?.values;
        if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
            res.status(400).json({ error: "Send { values: { ... } }." });
            return;
        }
        // Only known keys for the group, coerced to sane types (money =
        // non-negative integer BDT, flags = boolean), so stray or mistyped
        // fields never get persisted or break checkout.
        const allowed = SETTINGS_DEFAULTS[group];
        const clean = {};
        for (const key of Object.keys(allowed)) {
            if (key in incoming)
                clean[key] = incoming[key];
        }
        const values = normalizeSettings(group, {
            ...(await readSettings(group)),
            ...clean,
        });
        await prisma.storeSetting.upsert({
            where: { key: `settings:${group}` },
            create: { key: `settings:${group}`, value: JSON.stringify(values) },
            update: { value: JSON.stringify(values) },
        });
        await audit(req, "settings.update", group);
        res.json({ values });
    }
    catch (err) {
        fail(res, err, "Failed to save settings.");
    }
});
// ---------- roles (admin users) ----------
const publicAdmin = {
    id: true, name: true, phone: true, email: true, role: true,
    adminRole: true, lastActiveAt: true, phoneVerified: true, createdAt: true,
};
// GET /api/admin/roles
router.get("/roles", async (_req, res) => {
    try {
        const items = await prisma.user.findMany({
            where: { role: "admin" }, orderBy: { createdAt: "asc" }, select: publicAdmin,
        });
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to load admin users.");
    }
});
// POST /api/admin/roles {name, phone, email?, password, adminRole?}
router.post("/roles", async (req, res) => {
    try {
        const name = str(req.body?.name);
        const phone = normalizePhone(str(req.body?.phone));
        const email = str(req.body?.email).toLowerCase() || null;
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        const adminRole = str(req.body?.adminRole) || "Admin";
        if (name.length < 3) {
            res.status(400).json({ error: "Please enter the admin's full name." });
            return;
        }
        if (!phoneOk(phone)) {
            res.status(400).json({ error: "Enter a valid Bangladeshi mobile number." });
            return;
        }
        if (email && !emailOk(email)) {
            res.status(400).json({ error: "Enter a valid email address." });
            return;
        }
        if (password.length < 6) {
            res.status(400).json({ error: "Password must be at least 6 characters." });
            return;
        }
        const existing = await prisma.user.findFirst({
            where: { OR: [{ phone }, ...(email ? [{ email }] : [])] },
            select: { id: true },
        });
        if (existing) {
            res.status(409).json({ error: "An account with this phone/email already exists." });
            return;
        }
        const item = await prisma.user.create({
            data: {
                name, phone, email, adminRole,
                passwordHash: await hashPassword(password),
                role: "admin", phoneVerified: true,
            },
            select: publicAdmin,
        });
        await audit(req, "roles.create", `${item.name} (${item.phone}) as ${adminRole}`);
        res.status(201).json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to create admin user.");
    }
});
// PATCH /api/admin/roles/:id {adminRole}
router.patch("/roles/:id", async (req, res) => {
    try {
        const adminRole = str(req.body?.adminRole);
        if (!adminRole) {
            res.status(400).json({ error: "adminRole is required." });
            return;
        }
        const target = await prisma.user.findUnique({
            where: { id: req.params.id }, select: { id: true, name: true, role: true },
        });
        if (!target || target.role !== "admin") {
            res.status(404).json({ error: "Admin user not found." });
            return;
        }
        const item = await prisma.user.update({
            where: { id: target.id }, data: { adminRole }, select: publicAdmin,
        });
        await audit(req, "roles.update", `${item.name} -> ${adminRole}`);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to update admin role.");
    }
});
// DELETE /api/admin/roles/:id — demotes to customer (keeps their orders intact)
router.delete("/roles/:id", async (req, res) => {
    try {
        if (req.params.id === req.userId) {
            res.status(400).json({ error: "You cannot remove your own admin access." });
            return;
        }
        const target = await prisma.user.findUnique({
            where: { id: req.params.id }, select: { id: true, name: true, role: true },
        });
        if (!target || target.role !== "admin") {
            res.status(404).json({ error: "Admin user not found." });
            return;
        }
        await prisma.user.update({
            where: { id: target.id }, data: { role: "customer", adminRole: null },
        });
        await audit(req, "roles.demote", `${target.name} demoted to customer`);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to remove admin user.");
    }
});
// ---------- notifications ----------
// GET /api/admin/notifications — stored rows + live derived alerts
router.get("/notifications", async (_req, res) => {
    try {
        const [stored, pending, pendingReturns, lowStock] = await Promise.all([
            prisma.adminNotification.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
            prisma.order.count({ where: { status: OrderStatus.PENDING } }),
            prisma.returnRequest.count({ where: { status: "pending" } }),
            prisma.product.findMany({
                where: { stock: { lte: 10 } },
                select: { id: true, name: true, stock: true }, orderBy: { stock: "asc" }, take: 5,
            }),
        ]);
        const derived = [
            ...(pending > 0 ? [{
                    id: "derived-pending-orders",
                    title: `${pending} pending order${pending === 1 ? "" : "s"}`,
                    body: "New orders are waiting for confirmation.",
                    kind: "order", read: false, createdAt: null, link: "/admin/orders?status=pending",
                }] : []),
            ...(pendingReturns > 0 ? [{
                    id: "derived-pending-returns",
                    title: `${pendingReturns} pending return/exchange request${pendingReturns === 1 ? "" : "s"}`,
                    body: "Return/exchange requests are waiting for review.",
                    kind: "order", read: false, createdAt: null, link: "/admin/returns?status=pending",
                }] : []),
            ...(lowStock.length > 0 ? [{
                    id: "derived-low-stock",
                    title: "Low stock alert",
                    body: lowStock.map((p) => `${p.name} (${p.stock} left)`).join(", "),
                    kind: "stock", read: false, createdAt: null,
                    link: lowStock.length === 1 ? `/admin/products/${lowStock[0].id}/edit` : "/admin/inventory",
                }] : []),
        ];
        const items = [...derived, ...stored];
        res.json({ items, unread: items.filter((n) => !n.read).length });
    }
    catch (err) {
        fail(res, err, "Failed to load notifications.");
    }
});
// GET /api/admin/notifications/unread — polling fallback when SSE is down
router.get("/notifications/unread", async (_req, res) => {
    try {
        res.json({ unread: await unreadCount() });
    }
    catch (err) {
        fail(res, err, "Failed to load unread count.");
    }
});
// GET /api/admin/notifications/stream — Server-Sent Events (admin cookie auth).
// Events: "connected" {unread, at} once, "notification" {notification, unread, order?}
// on every new alert, plus a comment heartbeat every 25s so proxies keep it open.
router.get("/notifications/stream", async (req, res) => {
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    // Ask EventSource to reconnect after 3s if the connection drops.
    res.write("retry: 3000\n\n");
    addAdminClient(res);
    try {
        const unread = await unreadCount();
        res.write(`event: connected\ndata: ${JSON.stringify({ unread, at: new Date().toISOString() })}\n\n`);
    }
    catch { /* client still gets live events */ }
    const heartbeat = setInterval(() => {
        try {
            res.write(": heartbeat\n\n");
        }
        catch { /* cleaned up on close */ }
    }, 25000);
    req.on("close", () => {
        clearInterval(heartbeat);
        removeAdminClient(res);
    });
});
// POST /api/admin/notifications/:id/read — mark one stored notification read
router.post("/notifications/:id/read", async (req, res) => {
    try {
        if (!req.params.id.startsWith("derived-")) {
            await prisma.adminNotification.updateMany({
                where: { id: req.params.id, read: false }, data: { read: true },
            });
        }
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to mark notification as read.");
    }
});
// POST /api/admin/notifications/read-all
router.post("/notifications/read-all", async (_req, res) => {
    try {
        await prisma.adminNotification.updateMany({
            where: { read: false }, data: { read: true },
        });
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to mark notifications as read.");
    }
});
// ---------- audit log ----------
// GET /api/admin/audit?page&limit
router.get("/audit", async (req, res) => {
    try {
        const { page, limit, skip } = pageParams(req);
        const [items, total] = await Promise.all([
            prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, skip, take: limit }),
            prisma.auditLog.count(),
        ]);
        res.json({ items, total, page, pages: pages(total, limit) });
    }
    catch (err) {
        fail(res, err, "Failed to load audit log.");
    }
});
// ---------- product variants (size-wise stock) ----------
const VARIANT_SIZES = ["S", "M", "L", "XL"];
function variantData(body, partial) {
    const data = {};
    if (!partial || body.colour !== undefined || body.color !== undefined) {
        data.colour = cleanText(body.colour ?? body.color, 80);
    }
    if (!partial || body.colourHex !== undefined || body.colorHex !== undefined) {
        data.colourHex = cleanText(body.colourHex ?? body.colorHex, 20) || null;
    }
    if (!partial || body.size !== undefined) {
        data.size = cleanText(body.size, 10).toUpperCase();
    }
    if (!partial || body.sku !== undefined) {
        data.sku = cleanText(body.sku, 80).toUpperCase();
    }
    if (!partial || body.price !== undefined)
        data.price = optionalMoney(body.price);
    if (!partial || body.comparePrice !== undefined) {
        data.comparePrice = optionalMoney(body.comparePrice);
    }
    if (!partial || body.stock !== undefined) {
        data.stock = intInRange(body.stock, 0, 1_000_000);
    }
    if (!partial || body.active !== undefined)
        data.active = boolOr(body.active, true);
    return data;
}
function validateVariant(data, partial) {
    if ((!partial || data.colour !== undefined) && !str(data.colour))
        return "Variant colour is required.";
    if ((!partial || data.size !== undefined) &&
        !VARIANT_SIZES.includes(data.size)) {
        return `Variant size must be one of: ${VARIANT_SIZES.join(", ")}.`;
    }
    if (data.price !== undefined && data.price !== null &&
        (!Number.isFinite(data.price) || data.price < 0)) {
        return "Variant price must be a number of 0 or more, or empty to inherit.";
    }
    if (data.comparePrice !== undefined && data.comparePrice !== null &&
        (!Number.isFinite(data.comparePrice) || data.comparePrice < 0)) {
        return "Variant compare price must be a number of 0 or more, or empty to inherit.";
    }
    if (data.stock !== undefined && data.stock === null) {
        return "Variant stock must be a number of 0 or more.";
    }
    return null;
}
// GET /api/admin/products/:id/variants — all variants (incl. inactive)
router.get("/products/:id/variants", async (req, res) => {
    try {
        const product = await prisma.product.findUnique({ where: { id: req.params.id } });
        if (!product) {
            res.status(404).json({ error: "Product not found." });
            return;
        }
        const rows = await prisma.productVariant.findMany({
            where: { productId: product.id },
            orderBy: [{ colour: "asc" }, { size: "asc" }],
        });
        res.json({ items: rows.map((v) => variantView(v, product)), product });
    }
    catch (err) {
        fail(res, err, "Failed to load variants.");
    }
});
// GET /api/admin/variants?productId=&q=&lowStock=1
router.get("/variants", async (req, res) => {
    try {
        const productId = str(req.query.productId);
        const q = str(req.query.q);
        const items = await prisma.productVariant.findMany({
            where: {
                ...(productId ? { productId } : {}),
                ...(str(req.query.lowStock) ? { active: true, stock: { lte: 3 } } : {}),
                ...(q ? { OR: [
                        { sku: { contains: q, mode: "insensitive" } },
                        { colour: { contains: q, mode: "insensitive" } },
                        { product: { name: { contains: q, mode: "insensitive" } } },
                    ] } : {}),
            },
            include: { product: { select: { id: true, name: true, price: true, comparePrice: true, img: true } } },
            orderBy: [{ productId: "asc" }, { colour: "asc" }, { size: "asc" }],
            take: 500,
        });
        res.json({ items: items.map((v) => ({ ...variantView(v, v.product), product: v.product })) });
    }
    catch (err) {
        fail(res, err, "Failed to load variants.");
    }
});
// POST /api/admin/products/:id/variants
// {colour, colourHex?, size, sku?, price?, comparePrice?, stock?, active?}
// sku auto-generated (FAB-<PRODUCT>-<SIZE>, colour added if multi-colour) when omitted.
router.post("/products/:id/variants", async (req, res) => {
    try {
        const product = await prisma.product.findUnique({ where: { id: req.params.id } });
        if (!product) {
            res.status(404).json({ error: "Product not found." });
            return;
        }
        const data = variantData(req.body ?? {}, false);
        if (!str(data.colour))
            data.colour = product.colourName;
        if (!data.colourHex)
            data.colourHex = product.colourHex;
        if (data.stock === undefined || data.stock === null)
            data.stock = 0;
        if (data.price === undefined)
            data.price = null;
        if (data.comparePrice === undefined)
            data.comparePrice = null;
        const invalid = validateVariant(data, false);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        if (!str(data.sku)) {
            const colours = await prisma.productVariant.findMany({
                where: { productId: product.id }, select: { colour: true }, distinct: ["colour"],
            });
            const multi = colours.some((c) => c.colour !== data.colour);
            data.sku = variantSku(product.id, str(data.colour), str(data.size), multi);
        }
        const item = await prisma.productVariant.create({
            data: { productId: product.id, ...data },
        });
        await audit(req, "variant.create", `${product.name} ${item.colour}/${item.size} (${item.sku}) stock=${item.stock}`);
        res.status(201).json({ item: variantView(item, product) });
    }
    catch (err) {
        fail(res, err, "Failed to create variant.");
    }
});
// POST /api/admin/products/:id/variants/generate {colours?, sizes?, stockPerVariant?}
// Creates any missing colour x size variants from the product's own
// colour/sizes, splitting product stock when stockPerVariant is omitted.
// Existing variants (and their stock) are never touched.
router.post("/products/:id/variants/generate", async (req, res) => {
    try {
        const product = await prisma.product.findUnique({
            where: { id: req.params.id }, include: { variants: true },
        });
        if (!product) {
            res.status(404).json({ error: "Product not found." });
            return;
        }
        const colours = (Array.isArray(req.body?.colours) ? req.body.colours : [product.colourName])
            .map((c) => cleanText(c, 80)).filter(Boolean).slice(0, 10);
        const sizes = (Array.isArray(req.body?.sizes) ? req.body.sizes : parseSizes(product.sizes))
            .map((s) => cleanText(s, 10).toUpperCase())
            .filter((s) => VARIANT_SIZES.includes(s));
        if (!colours.length || !sizes.length) {
            res.status(400).json({ error: "Give at least one colour and one valid size." });
            return;
        }
        const combos = colours.flatMap((colour) => sizes.map((size) => ({ colour, size })));
        const missing = combos.filter(({ colour, size }) => !product.variants.some((v) => v.colour === colour && v.size === size));
        const perVariant = intInRange(req.body?.stockPerVariant, 0, 1_000_000);
        const shares = perVariant != null
            ? missing.map(() => perVariant)
            : splitStock(product.stock, combos.length)
                .filter((_, i) => missing.includes(combos[i]));
        const created = [];
        for (const [i, { colour, size }] of missing.entries()) {
            created.push(await prisma.productVariant.create({
                data: {
                    productId: product.id,
                    colour,
                    colourHex: colour === product.colourName ? product.colourHex : null,
                    size: size,
                    sku: variantSku(product.id, colour, size, colours.length > 1),
                    stock: shares[i] ?? 0,
                },
            }));
        }
        await audit(req, "variant.generate", `${product.name}: ${created.length} created, ${combos.length - missing.length} existed`);
        const rows = await prisma.productVariant.findMany({
            where: { productId: product.id }, orderBy: [{ colour: "asc" }, { size: "asc" }],
        });
        res.status(201).json({
            created: created.length,
            items: rows.map((v) => variantView(v, product)),
        });
    }
    catch (err) {
        fail(res, err, "Failed to generate variants.");
    }
});
// PATCH /api/admin/variants/:id — partial variant update
router.patch("/variants/:id", async (req, res) => {
    try {
        const data = variantData(req.body ?? {}, true);
        const invalid = validateVariant(data, true);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        if (data.sku !== undefined && !str(data.sku)) {
            res.status(400).json({ error: "SKU cannot be empty." });
            return;
        }
        const item = await prisma.productVariant.update({
            where: { id: req.params.id }, data: data,
            include: { product: true },
        });
        await audit(req, "variant.update", `${item.product.name} ${item.colour}/${item.size} (${item.sku}) stock=${item.stock}`);
        res.json({ item: variantView(item, item.product) });
    }
    catch (err) {
        fail(res, err, "Failed to update variant.");
    }
});
// PATCH /api/admin/inventory/variants/:id {stock}
router.patch("/inventory/variants/:id", async (req, res) => {
    try {
        const stock = intInRange(req.body?.stock, 0, 1_000_000);
        if (stock == null) {
            res.status(400).json({ error: "Stock must be a number of 0 or more." });
            return;
        }
        const item = await prisma.productVariant.update({
            where: { id: req.params.id }, data: { stock },
            include: { product: true },
        });
        await audit(req, "inventory.variant.update", `${item.product.name} ${item.colour}/${item.size} stock=${item.stock}`);
        res.json({ item: variantView(item, item.product) });
    }
    catch (err) {
        fail(res, err, "Failed to update variant stock.");
    }
});
// DELETE /api/admin/variants/:id — blocked when the variant has orders
// (deactivate with active:false instead, history/snapshots stay intact)
router.delete("/variants/:id", async (req, res) => {
    try {
        const item = await prisma.productVariant.findUnique({ where: { id: req.params.id } });
        if (!item) {
            res.status(404).json({ error: "Variant not found." });
            return;
        }
        const ordered = await prisma.orderItem.count({ where: { variantId: item.id } });
        if (ordered > 0) {
            res.status(409).json({
                error: "This variant has orders and cannot be deleted. Deactivate it instead (active: false).",
            });
            return;
        }
        await prisma.productVariant.delete({ where: { id: item.id } });
        await audit(req, "variant.delete", `${item.productId} ${item.colour}/${item.size} (${item.sku})`);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to delete variant.");
    }
});
// ---------- return / exchange requests ----------
const RETURN_STATUSES_ADMIN = [
    "pending", "approved", "rejected", "received", "refunded", "exchanged",
];
// GET /api/admin/returns?status&q&page&limit
router.get("/returns", async (req, res) => {
    try {
        const status = str(req.query.status).toLowerCase();
        const q = str(req.query.q);
        const { page, limit, skip } = pageParams(req);
        const where = {
            ...(RETURN_STATUSES_ADMIN.includes(status) ? { status } : {}),
            ...(q ? { OR: [
                    { orderCode: { contains: q, mode: "insensitive" } },
                    { customerName: { contains: q, mode: "insensitive" } },
                    { phone: { contains: q } },
                    { reason: { contains: q, mode: "insensitive" } },
                ] } : {}),
        };
        const [items, total] = await Promise.all([
            prisma.returnRequest.findMany({
                where, orderBy: { createdAt: "desc" }, skip, take: limit,
                include: { order: { select: { id: true, orderCode: true, total: true, status: true } } },
            }),
            prisma.returnRequest.count({ where }),
        ]);
        res.json({ items, total, page, pages: pages(total, limit) });
    }
    catch (err) {
        fail(res, err, "Failed to load return requests.");
    }
});
// GET /api/admin/returns/:id
router.get("/returns/:id", async (req, res) => {
    try {
        const item = await prisma.returnRequest.findUnique({
            where: { id: req.params.id },
            include: { order: { include: orderInclude } },
        });
        if (!item) {
            res.status(404).json({ error: "Return request not found." });
            return;
        }
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to load return request.");
    }
});
// PATCH /api/admin/returns/:id {status?, adminNote?, restock?}
// restock:true adds returned qty back to variant stock (or product
// stock when the line had no variant) exactly once: the restocked
// flag is claimed atomically in the same transaction as the stock
// increments, so repeats/concurrent calls never double-restock.
router.patch("/returns/:id", async (req, res) => {
    try {
        const existing = await prisma.returnRequest.findUnique({ where: { id: req.params.id } });
        if (!existing) {
            res.status(404).json({ error: "Return request not found." });
            return;
        }
        const status = req.body?.status === undefined
            ? existing.status
            : str(req.body.status).toLowerCase();
        if (!RETURN_STATUSES_ADMIN.includes(status)) {
            res.status(400).json({ error: `Status must be one of: ${RETURN_STATUSES_ADMIN.join(", ")}.` });
            return;
        }
        const adminNote = req.body?.adminNote === undefined
            ? existing.adminNote
            : cleanLongText(req.body.adminNote, 2000) || null;
        if (req.body?.restock === true && status === "rejected") {
            res.status(400).json({
                error: "A rejected return cannot restock. Receive the items first.",
            });
            return;
        }
        // Restock exactly once: the claim below is an atomic updateMany
        // guarded on restocked=false inside the same transaction as the
        // stock increments, so repeat/concurrent restock requests are
        // idempotent no-ops (restockedNow:false), never double stock.
        const wantRestock = req.body?.restock === true && !existing.restocked;
        let restockedNow = false;
        const item = await prisma.$transaction(async (tx) => {
            if (wantRestock) {
                const claim = await tx.returnRequest.updateMany({
                    where: { id: existing.id, restocked: false },
                    data: { status, adminNote, restocked: true },
                });
                if (claim.count !== 1) {
                    // Someone else restocked first; return current state as-is.
                    return tx.returnRequest.findUniqueOrThrow({
                        where: { id: existing.id },
                    });
                }
                restockedNow = true;
                const lines = Array.isArray(existing.items) ? existing.items : [];
                const byVariant = new Map();
                const byProduct = new Map();
                for (const raw of lines) {
                    const qty = intInRange(raw?.qty, 1, 99) ?? 0;
                    if (!qty)
                        continue;
                    const variantId = str(raw?.variantId);
                    const productId = str(raw?.productId);
                    // Mirror order creation: variant lines restore variant stock
                    // only, non-variant lines restore product stock only.
                    if (variantId)
                        byVariant.set(variantId, (byVariant.get(variantId) ?? 0) + qty);
                    else if (productId)
                        byProduct.set(productId, (byProduct.get(productId) ?? 0) + qty);
                }
                for (const [variantId, qty] of byVariant) {
                    await tx.productVariant.updateMany({
                        where: { id: variantId }, data: { stock: { increment: qty } },
                    });
                }
                for (const [productId, qty] of byProduct) {
                    await tx.product.updateMany({
                        where: { id: productId }, data: { stock: { increment: qty } },
                    });
                }
                return tx.returnRequest.findUniqueOrThrow({
                    where: { id: existing.id },
                });
            }
            return tx.returnRequest.update({
                where: { id: existing.id },
                data: { status, adminNote },
            });
        });
        await notify(`Return ${item.orderCode} ${status}`, `${item.type} request for order ${item.orderCode} is now ${status}${restockedNow ? " (stock restored)" : ""}.`, "order", `/admin/returns/${item.id}`);
        await audit(req, "return.update", `${item.orderCode}: ${existing.status} -> ${status}${restockedNow ? " +restock" : ""}`);
        res.json({ item, restockedNow });
    }
    catch (err) {
        fail(res, err, "Failed to update return request.");
    }
});
// ---------- contact messages ----------
const CONTACT_STATUSES = ["new", "read", "replied", "archived"];
// GET /api/admin/contact?status&q&page&limit
router.get("/contact", async (req, res) => {
    try {
        const status = str(req.query.status).toLowerCase();
        const q = str(req.query.q);
        const { page, limit, skip } = pageParams(req);
        const where = {
            ...(CONTACT_STATUSES.includes(status) ? { status } : {}),
            ...(q ? { OR: [
                    { name: { contains: q, mode: "insensitive" } },
                    { email: { contains: q, mode: "insensitive" } },
                    { phone: { contains: q } },
                    { subject: { contains: q, mode: "insensitive" } },
                    { message: { contains: q, mode: "insensitive" } },
                ] } : {}),
        };
        const [items, total, unread] = await Promise.all([
            prisma.contactMessage.findMany({
                where, orderBy: { createdAt: "desc" }, skip, take: limit,
            }),
            prisma.contactMessage.count({ where }),
            prisma.contactMessage.count({ where: { status: "new" } }),
        ]);
        res.json({ items, total, unread, page, pages: pages(total, limit) });
    }
    catch (err) {
        fail(res, err, "Failed to load contact messages.");
    }
});
// GET /api/admin/contact/:id
router.get("/contact/:id", async (req, res) => {
    try {
        const item = await prisma.contactMessage.findUnique({
            where: { id: req.params.id },
        });
        if (!item) {
            res.status(404).json({ error: "Contact message not found." });
            return;
        }
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to load contact message.");
    }
});
// PATCH /api/admin/contact/:id {status: new|read|replied|archived}
router.patch("/contact/:id", async (req, res) => {
    try {
        const status = str(req.body?.status).toLowerCase();
        if (!CONTACT_STATUSES.includes(status)) {
            res.status(400).json({
                error: `Status must be one of: ${CONTACT_STATUSES.join(", ")}.`,
            });
            return;
        }
        const item = await prisma.contactMessage.update({
            where: { id: req.params.id }, data: { status },
        });
        await audit(req, "contact.update", `${item.email}: -> ${status}`);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to update contact message.");
    }
});
// ---------- newsletter campaigns ----------
// GET /api/admin/newsletter/campaigns
router.get("/newsletter/campaigns", async (_req, res) => {
    try {
        const items = await prisma.newsletterCampaign.findMany({
            orderBy: { createdAt: "desc" }, take: 100,
        });
        res.json({ items, smtpConfigured: smtpConfigured() });
    }
    catch (err) {
        fail(res, err, "Failed to load campaigns.");
    }
});
// POST /api/admin/newsletter/campaign {subject, body, testEmail?}
// SMTP configured  -> sends now, status sent|partial|failed with real counts.
// SMTP not set     -> stored as status "queued", sentCount 0 (never faked).
// testEmail        -> sends only to that address (still needs SMTP).
router.post("/newsletter/campaign", async (req, res) => {
    try {
        const subject = cleanText(req.body?.subject, 200);
        const body = cleanLongText(req.body?.body, 20000);
        const testEmail = cleanText(req.body?.testEmail, 254).toLowerCase();
        if (!subject) {
            res.status(400).json({ error: "Campaign subject is required." });
            return;
        }
        if (body.length < 3) {
            res.status(400).json({ error: "Campaign body is required." });
            return;
        }
        if (testEmail && !emailOk(testEmail)) {
            res.status(400).json({ error: "Valid test email is required." });
            return;
        }
        const recipients = testEmail
            ? [testEmail]
            : (await prisma.newsletterSubscriber.findMany({ select: { email: true } }))
                .map((s) => s.email);
        const campaign = await prisma.newsletterCampaign.create({
            data: {
                subject, body,
                status: "queued",
                recipientCount: recipients.length,
                createdById: req.userId ?? null,
            },
        });
        if (!smtpConfigured()) {
            await audit(req, "newsletter.campaign.queued", `${subject} -> ${recipients.length} (SMTP not configured)`);
            res.status(201).json({
                item: campaign,
                smtpConfigured: false,
                message: "Campaign saved as queued. Set SMTP_HOST/SMTP_USER/SMTP_PASS to send — nothing was sent.",
            });
            return;
        }
        if (!recipients.length) {
            const item = await prisma.newsletterCampaign.update({
                where: { id: campaign.id },
                data: { status: "failed", error: "No subscribers to send to." },
            });
            res.status(201).json({ item, smtpConfigured: true, message: "No subscribers — nothing sent." });
            return;
        }
        await prisma.newsletterCampaign.update({
            where: { id: campaign.id }, data: { status: "sending" },
        });
        const result = await sendCampaignMail(subject, body, recipients);
        const status = result.failed === 0 ? "sent" : result.sent === 0 ? "failed" : "partial";
        const item = await prisma.newsletterCampaign.update({
            where: { id: campaign.id },
            data: {
                status,
                sentCount: result.sent,
                failedCount: result.failed,
                error: result.firstError,
                sentAt: result.sent > 0 ? new Date() : null,
            },
        });
        await audit(req, "newsletter.campaign.send", `${subject} -> sent ${result.sent}/${recipients.length}${testEmail ? " (test)" : ""}`);
        await notify(`Newsletter campaign ${status}`, `"${subject}" sent to ${result.sent}/${recipients.length} subscribers.`, "newsletter", "/admin/newsletter");
        res.status(201).json({ item, smtpConfigured: true });
    }
    catch (err) {
        fail(res, err, "Failed to send campaign.");
    }
});
export default router;
