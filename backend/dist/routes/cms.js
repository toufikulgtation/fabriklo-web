import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { cleanText } from "../lib/validate.js";
import { CONTENT_KEY_PATTERN, MAX_CONTENT_BYTES, deleteContent, readAllContent, readContent, sanitizeContentValue, writeContent, } from "../lib/content.js";
import { CONTENT_DEFAULTS, isContentKey } from "../lib/content-defaults.js";
/**
 * CMS routes (2026-12-28):
 *  Admin (mounted at /api/admin, admin JWT required):
 *    GET    /hero-slides            list all (sorted)
 *    POST   /hero-slides            create
 *    PUT    /hero-slides/reorder    { ids: [...] } or { items: [{id, sortOrder}] }
 *    GET    /hero-slides/:id
 *    PATCH  /hero-slides/:id        update (PUT accepted too)
 *    PATCH  /hero-slides/:id/toggle { active?: boolean } — flips when omitted
 *    DELETE /hero-slides/:id
 *    GET    /content                list blocks (stored + defaults)
 *    GET    /content/:key
 *    PUT    /content/:key           { value: <any JSON> }
 *    DELETE /content/:key           drop override, back to default
 *  Public (mounted at /api/content):
 *    GET    /                       { heroSlides: active+sorted, content: {key: value} }
 *    GET    /hero-slides            active slides only
 *    GET    /:key                   one content block
 * Every admin mutation writes an AuditLog row.
 */
const str = (v) => (typeof v === "string" ? v.trim() : "");
const boolOr = (v, fallback) => typeof v === "boolean" ? v : fallback;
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
    console.error("cms route error:", err);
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
// ---------- hero slides ----------
const slideInclude = {
    product: {
        select: {
            id: true, name: true, short: true, cat: true, price: true,
            img: true, colourName: true, colourHex: true, published: true,
        },
    },
};
const slideOrder = [{ sortOrder: "asc" }, { createdAt: "asc" }];
/** Internal path or https URL only — never javascript:/data: links. */
function hrefOk(v) {
    return v.startsWith("/") || v.startsWith("https://") || v.startsWith("http://");
}
function imageOk(v) {
    return (v.startsWith("/") ||
        v.startsWith("https://") ||
        v.startsWith("http://") ||
        v.startsWith("data:image/"));
}
function slideData(body, partial) {
    const data = {};
    const set = (key, value) => {
        if (!partial || body[key] !== undefined)
            data[key] = value;
    };
    set("productId", str(body.productId) || null);
    set("title", cleanText(body.title, 120));
    set("tagline", cleanText(body.tagline, 300));
    set("imageUrl", str(body.imageUrl).slice(0, 2048));
    set("ctaLabel", cleanText(body.ctaLabel, 60) || "View Details");
    set("ctaHref", str(body.ctaHref).slice(0, 2048) || "/shop");
    const sort = Number(body.sortOrder);
    set("sortOrder", Number.isFinite(sort) ? Math.trunc(sort) : 0);
    set("active", boolOr(body.active, true));
    return data;
}
function validateSlide(data, partial) {
    if ((!partial || data.title !== undefined) && !data.title) {
        return "Slide title is required.";
    }
    if ((!partial || data.imageUrl !== undefined) && data.imageUrl && !imageOk(data.imageUrl)) {
        return "Image URL must start with / or https://.";
    }
    if (!partial && !data.imageUrl && !data.productId) {
        return "Give the slide an image URL or link it to a product.";
    }
    if (data.ctaHref !== undefined && !hrefOk(data.ctaHref)) {
        return "CTA link must start with / or https://.";
    }
    return null;
}
/** Fill image/title from the linked product when the admin left them blank. */
async function resolveSlide(data) {
    if (!data.productId)
        return null;
    const product = await prisma.product.findUnique({
        where: { id: data.productId },
        select: { id: true, name: true, short: true, img: true, desc: true },
    });
    if (!product)
        return `Product "${data.productId}" does not exist.`;
    if (!data.imageUrl)
        data.imageUrl = product.img;
    if (!data.title)
        data.title = product.short || product.name;
    if (!data.tagline)
        data.tagline = `${product.name} — ${product.desc}`;
    if (!data.ctaHref || data.ctaHref === "/shop")
        data.ctaHref = `/products/${product.id}`;
    return null;
}
export const adminCmsRouter = Router();
adminCmsRouter.use(requireAuth, requireAdmin);
// GET /api/admin/hero-slides — all slides, display order
adminCmsRouter.get("/hero-slides", async (_req, res) => {
    try {
        const items = await prisma.heroSlide.findMany({
            orderBy: [...slideOrder],
            include: slideInclude,
        });
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to load hero slides.");
    }
});
// POST /api/admin/hero-slides
adminCmsRouter.post("/hero-slides", async (req, res) => {
    try {
        const body = (req.body ?? {});
        const data = slideData(body, false);
        const invalid = validateSlide(data, false);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        const productError = await resolveSlide(data);
        if (productError) {
            res.status(400).json({ error: productError });
            return;
        }
        if (body.sortOrder === undefined) {
            const last = await prisma.heroSlide.findFirst({
                orderBy: { sortOrder: "desc" }, select: { sortOrder: true },
            });
            data.sortOrder = (last?.sortOrder ?? -1) + 1;
        }
        const item = await prisma.heroSlide.create({
            data: data,
            include: slideInclude,
        });
        await audit(req, "hero-slide.create", `${item.title} (${item.id})`);
        res.status(201).json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to create hero slide.");
    }
});
// PUT /api/admin/hero-slides/reorder { ids: [...] } | { items: [{id, sortOrder}] }
// Declared before /hero-slides/:id so "reorder" is never read as an id.
adminCmsRouter.put("/hero-slides/reorder", async (req, res) => {
    try {
        const body = (req.body ?? {});
        let pairs = [];
        if (Array.isArray(body.ids)) {
            pairs = body.ids
                .map((id, i) => ({ id: str(id), sortOrder: i }))
                .filter((p) => p.id);
        }
        else if (Array.isArray(body.items)) {
            pairs = body.items
                .map((it) => ({ id: str(it?.id), sortOrder: Math.trunc(Number(it?.sortOrder)) }))
                .filter((p) => p.id && Number.isFinite(p.sortOrder));
        }
        if (!pairs.length) {
            res.status(400).json({ error: "Send { ids: [...] } in display order." });
            return;
        }
        const existing = await prisma.heroSlide.findMany({
            where: { id: { in: pairs.map((p) => p.id) } }, select: { id: true },
        });
        if (existing.length !== pairs.length) {
            res.status(400).json({ error: "One or more slide ids do not exist." });
            return;
        }
        await prisma.$transaction(pairs.map((p) => prisma.heroSlide.update({ where: { id: p.id }, data: { sortOrder: p.sortOrder } })));
        await audit(req, "hero-slide.reorder", pairs.map((p) => p.id).join(", "));
        const items = await prisma.heroSlide.findMany({
            orderBy: [...slideOrder],
            include: slideInclude,
        });
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to reorder hero slides.");
    }
});
// GET /api/admin/hero-slides/:id
adminCmsRouter.get("/hero-slides/:id", async (req, res) => {
    try {
        const item = await prisma.heroSlide.findUnique({
            where: { id: req.params.id },
            include: slideInclude,
        });
        if (!item) {
            res.status(404).json({ error: "Hero slide not found." });
            return;
        }
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to load hero slide.");
    }
});
async function updateSlide(req, res) {
    try {
        const body = (req.body ?? {});
        const data = slideData(body, true);
        const invalid = validateSlide(data, true);
        if (invalid) {
            res.status(400).json({ error: invalid });
            return;
        }
        if (data.productId) {
            const productError = await resolveSlide(data);
            if (productError) {
                res.status(400).json({ error: productError });
                return;
            }
        }
        const item = await prisma.heroSlide.update({
            where: { id: String(req.params.id) },
            data,
            include: slideInclude,
        });
        await audit(req, "hero-slide.update", `${item.title} (${item.id})`);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to update hero slide.");
    }
}
// PATCH|PUT /api/admin/hero-slides/:id
adminCmsRouter.patch("/hero-slides/:id", updateSlide);
adminCmsRouter.put("/hero-slides/:id", updateSlide);
// PATCH /api/admin/hero-slides/:id/toggle { active?: boolean }
adminCmsRouter.patch("/hero-slides/:id/toggle", async (req, res) => {
    try {
        const current = await prisma.heroSlide.findUnique({
            where: { id: req.params.id }, select: { active: true, title: true },
        });
        if (!current) {
            res.status(404).json({ error: "Hero slide not found." });
            return;
        }
        const active = boolOr(req.body?.active, !current.active);
        const item = await prisma.heroSlide.update({
            where: { id: req.params.id },
            data: { active },
            include: slideInclude,
        });
        await audit(req, "hero-slide.toggle", `${item.title} -> ${active ? "active" : "hidden"}`);
        res.json({ item });
    }
    catch (err) {
        fail(res, err, "Failed to toggle hero slide.");
    }
});
// DELETE /api/admin/hero-slides/:id
adminCmsRouter.delete("/hero-slides/:id", async (req, res) => {
    try {
        const item = await prisma.heroSlide.delete({ where: { id: req.params.id } });
        await audit(req, "hero-slide.delete", `${item.title} (${item.id})`);
        res.json({ ok: true });
    }
    catch (err) {
        fail(res, err, "Failed to delete hero slide.");
    }
});
// ---------- site content blocks ----------
// GET /api/admin/content — every block, stored value or homepage default
adminCmsRouter.get("/content", async (_req, res) => {
    try {
        const items = await readAllContent();
        res.json({ items, keys: Object.keys(CONTENT_DEFAULTS) });
    }
    catch (err) {
        fail(res, err, "Failed to load site content.");
    }
});
// GET /api/admin/content/:key
adminCmsRouter.get("/content/:key", async (req, res) => {
    try {
        const key = req.params.key;
        if (!CONTENT_KEY_PATTERN.test(key)) {
            res.status(400).json({ error: "Invalid content key." });
            return;
        }
        const entry = await readContent(key);
        if (!entry) {
            res.status(404).json({ error: "Unknown content key." });
            return;
        }
        res.json(entry);
    }
    catch (err) {
        fail(res, err, "Failed to load site content.");
    }
});
// PUT /api/admin/content/:key { value: <any JSON> }
adminCmsRouter.put("/content/:key", async (req, res) => {
    try {
        const key = req.params.key;
        if (!CONTENT_KEY_PATTERN.test(key)) {
            res.status(400).json({ error: "Content key must be lowercase letters, digits and dashes." });
            return;
        }
        if (!req.body || !("value" in req.body)) {
            res.status(400).json({ error: "Send { value: { ... } }." });
            return;
        }
        const value = sanitizeContentValue(req.body.value);
        if (value === undefined) {
            res.status(400).json({ error: "Value must be JSON (object, array, string, number or boolean)." });
            return;
        }
        if (JSON.stringify(value).length > MAX_CONTENT_BYTES) {
            res.status(413).json({ error: "Content block is too large (64 KB max)." });
            return;
        }
        const entry = await writeContent(key, value);
        await audit(req, "content.update", key);
        res.json(entry);
    }
    catch (err) {
        fail(res, err, "Failed to save site content.");
    }
});
// DELETE /api/admin/content/:key — remove override; default takes over again
adminCmsRouter.delete("/content/:key", async (req, res) => {
    try {
        const key = req.params.key;
        if (!CONTENT_KEY_PATTERN.test(key)) {
            res.status(400).json({ error: "Invalid content key." });
            return;
        }
        const removed = await deleteContent(key);
        if (!removed && !isContentKey(key)) {
            res.status(404).json({ error: "Unknown content key." });
            return;
        }
        await audit(req, "content.reset", key);
        const entry = await readContent(key);
        res.json({ ok: true, ...(entry ?? { key, value: null, source: "default", updatedAt: null }) });
    }
    catch (err) {
        fail(res, err, "Failed to reset site content.");
    }
});
// ---------- public ----------
export const publicContentRouter = Router();
/** Public slides: active, and not linked to an unpublished product. */
const publicSlideWhere = {
    active: true,
    OR: [{ productId: null }, { product: { is: { published: true } } }],
};
function publicCache(res) {
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
}
// GET /api/content — homepage payload: active hero slides + all blocks
publicContentRouter.get("/", async (_req, res) => {
    try {
        const [heroSlides, entries] = await Promise.all([
            prisma.heroSlide.findMany({
                where: publicSlideWhere,
                orderBy: [...slideOrder],
                include: slideInclude,
            }),
            readAllContent(),
        ]);
        const content = {};
        for (const entry of entries)
            content[entry.key] = entry.value;
        publicCache(res);
        res.json({ heroSlides, content });
    }
    catch (err) {
        fail(res, err, "Failed to load site content.");
    }
});
// GET /api/content/hero-slides — active slides only (before /:key)
publicContentRouter.get("/hero-slides", async (_req, res) => {
    try {
        const items = await prisma.heroSlide.findMany({
            where: publicSlideWhere,
            orderBy: [...slideOrder],
            include: slideInclude,
        });
        publicCache(res);
        res.json({ items });
    }
    catch (err) {
        fail(res, err, "Failed to load hero slides.");
    }
});
// GET /api/content/:key — one block (stored override or default)
publicContentRouter.get("/:key", async (req, res) => {
    try {
        const key = req.params.key;
        if (!CONTENT_KEY_PATTERN.test(key)) {
            res.status(400).json({ error: "Invalid content key." });
            return;
        }
        const entry = await readContent(key);
        if (!entry) {
            res.status(404).json({ error: "Unknown content key." });
            return;
        }
        publicCache(res);
        res.json(entry);
    }
    catch (err) {
        fail(res, err, "Failed to load site content.");
    }
});
