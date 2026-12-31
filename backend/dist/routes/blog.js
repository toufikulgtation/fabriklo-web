import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { cleanText, intInRange } from "../lib/validate.js";
const router = Router();
// GET /api/blog?category=&q=&limit= — published posts only, newest first
router.get("/", async (req, res) => {
    try {
        const category = cleanText(req.query.category, 80);
        const q = cleanText(req.query.q, 100);
        const limit = Math.min(50, Math.max(1, intInRange(req.query.limit, 1, 50) ?? 20));
        const items = await prisma.blogPost.findMany({
            where: {
                status: "published",
                ...(category ? { category } : {}),
                ...(q
                    ? {
                        OR: [
                            { title: { contains: q, mode: "insensitive" } },
                            { content: { contains: q, mode: "insensitive" } },
                            { tags: { contains: q, mode: "insensitive" } },
                        ],
                    }
                    : {}),
            },
            orderBy: { createdAt: "desc" },
            take: limit,
        });
        res.json({ items });
    }
    catch (err) {
        console.error("GET /api/blog error:", err);
        res.status(500).json({ error: "Failed to load blog posts" });
    }
});
// GET /api/blog/:slug — published post by slug (or id)
router.get("/:slug", async (req, res) => {
    try {
        const item = await prisma.blogPost.findFirst({
            where: {
                status: "published",
                OR: [{ slug: req.params.slug }, { id: req.params.slug }],
            },
        });
        if (!item) {
            res.status(404).json({ error: "Blog post not found" });
            return;
        }
        res.json({ item });
    }
    catch (err) {
        console.error("GET /api/blog/:slug error:", err);
        res.status(500).json({ error: "Failed to load blog post" });
    }
});
export default router;
