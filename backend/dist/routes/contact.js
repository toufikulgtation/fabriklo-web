import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { notifyAdmin } from "../lib/events.js";
import { contactLimit } from "../middleware/security.js";
import { cleanEmail, cleanLongText, cleanText, emailLooksValid, } from "../lib/validate.js";
const router = Router();
// POST /api/contact {name, email, phone?, subject?, message}
// Persists a ContactMessage row (admin: GET /api/admin/contact).
// No fake success: validation failures are 400, DB failures are 500.
router.post("/", contactLimit, async (req, res) => {
    try {
        const body = (req.body ?? {});
        const name = cleanText(body.name, 120);
        const email = cleanEmail(body.email);
        const phone = cleanText(body.phone, 20) || null;
        const subject = cleanText(body.subject, 160) || null;
        const message = cleanLongText(body.message, 4000);
        if (name.length < 2) {
            res.status(400).json({ error: "Please enter your name." });
            return;
        }
        if (!emailLooksValid(email)) {
            res.status(400).json({ error: "Valid email address is required." });
            return;
        }
        if (phone &&
            !/^(\+?880|0)?1[3-9]\d{8}$/.test(phone.replace(/[\s-]/g, ""))) {
            res.status(400).json({
                error: "Enter a valid Bangladesh mobile number, or leave phone empty.",
            });
            return;
        }
        if (message.length < 3) {
            res.status(400).json({ error: "Please write your message." });
            return;
        }
        const item = await prisma.contactMessage.create({
            data: { name, email, phone, subject, message, status: "new" },
            select: { id: true, status: true, createdAt: true },
        });
        await notifyAdmin(`New contact message from ${name}`, subject ?? message.slice(0, 120), "info", "/admin/contact");
        res.status(201).json({
            item,
            message: "Thanks! Your message has been received.",
        });
    }
    catch (err) {
        console.error("POST /api/contact error:", err);
        res.status(500).json({ error: "Failed to send message. Please try again." });
    }
});
export default router;
