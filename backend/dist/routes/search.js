import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { searchLimit } from "../middleware/security.js";
import { cleanText, intInRange } from "../lib/validate.js";
const router = Router();
// GET /api/search/suggest?q=hood&limit=6
// -> { query, products: [{id,name,img,price,cat,colourName,stock}],
//      categories: [{id,name,slug}], blog: [{id,slug,title,category,cover}] }
router.get("/suggest", searchLimit, async (req, res) => {
    try {
        const q = cleanText(req.query.q, 100);
        const limit = Math.min(12, Math.max(1, intInRange(req.query.limit, 1, 12) ?? 6));
        if (q.length < 2) {
            res.json({ query: q, products: [], categories: [], blog: [] });
            return;
        }
        const contains = { contains: q, mode: "insensitive" };
        const [products, categories, blog] = await Promise.all([
            prisma.product.findMany({
                where: {
                    published: true,
                    OR: [
                        { name: contains }, { desc: contains },
                        { colourName: contains }, { short: contains },
                    ],
                },
                include: { variants: { where: { active: true }, select: { stock: true } } },
                orderBy: [{ featured: "desc" }, { createdAt: "asc" }],
                take: limit,
            }),
            prisma.category.findMany({
                where: { visible: true, OR: [{ name: contains }, { slug: contains }] },
                orderBy: { sort: "asc" },
                take: limit,
                select: { id: true, name: true, slug: true },
            }),
            prisma.blogPost.findMany({
                where: {
                    status: "published",
                    OR: [{ title: contains }, { tags: contains }, { category: contains }],
                },
                orderBy: { createdAt: "desc" },
                take: limit,
                select: { id: true, slug: true, title: true, category: true, cover: true },
            }),
        ]);
        res.json({
            query: q,
            products: products.map((p) => ({
                id: p.id,
                name: p.name,
                img: p.img,
                price: p.price,
                comparePrice: p.comparePrice,
                cat: p.cat,
                colourName: p.colourName,
                stock: p.variants.length
                    ? p.variants.reduce((s, v) => s + Math.max(0, v.stock), 0)
                    : Math.max(0, p.stock),
            })),
            categories,
            blog,
        });
    }
    catch (err) {
        console.error("GET /api/search/suggest error:", err);
        res.status(500).json({ error: "Failed to load suggestions" });
    }
});
export default router;
