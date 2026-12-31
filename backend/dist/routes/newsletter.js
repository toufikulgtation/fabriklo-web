import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { notifyAdmin } from "../lib/events.js";
import { newsletterLimit } from "../middleware/security.js";
import { cleanEmail, emailLooksValid } from "../lib/validate.js";
const router = Router();
// POST /api/newsletter {email}
// Persists a NewsletterSubscriber row. Duplicate email is NOT an error
// and NOT a fake new signup: 200 {alreadySubscribed:true}. New: 201.
router.post("/", newsletterLimit, async (req, res) => {
    try {
        const email = cleanEmail(req.body?.email);
        if (!emailLooksValid(email)) {
            res.status(400).json({ error: "Valid email address is required" });
            return;
        }
        const existing = await prisma.newsletterSubscriber.findUnique({
            where: { email },
        });
        if (existing) {
            res.json({
                subscriber: existing,
                alreadySubscribed: true,
                message: "This email is already subscribed.",
            });
            return;
        }
        try {
            const subscriber = await prisma.newsletterSubscriber.create({
                data: { email },
            });
            await notifyAdmin("New newsletter subscriber", email, "newsletter", "/admin/newsletter");
            res.status(201).json({
                subscriber,
                alreadySubscribed: false,
                message: "Subscribed. Welcome to Fabriklo!",
            });
        }
        catch (err) {
            // Concurrent duplicate signup won the unique-email race.
            if (err?.code === "P2002") {
                const subscriber = await prisma.newsletterSubscriber.findUnique({
                    where: { email },
                });
                res.json({
                    subscriber,
                    alreadySubscribed: true,
                    message: "This email is already subscribed.",
                });
                return;
            }
            throw err;
        }
    }
    catch (err) {
        console.error("POST /api/newsletter error:", err);
        res.status(500).json({ error: "Failed to subscribe" });
    }
});
export default router;
