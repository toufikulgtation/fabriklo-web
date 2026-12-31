import { Router } from "express";
import { findAndEvaluateCoupon } from "../lib/coupons.js";
import { couponLimit } from "../middleware/security.js";
import { cleanText, intInRange } from "../lib/validate.js";
const router = Router();
// POST /api/coupons/validate {code, subtotal, shipping?|zone?}
// -> 200 {valid:true, code, type, value, discount, shippingDiscount,
//         shipping, total, minSpend, usageLimit, usedCount, expiresAt}
// -> 200 {valid:false, error, code, ...}  (200 so checkout UI can show
//    the message without treating it as a transport failure)
router.post("/validate", couponLimit, async (req, res) => {
    try {
        const code = cleanText(req.body?.code ?? req.body?.promoCode, 40).toUpperCase();
        const subtotal = intInRange(req.body?.subtotal, 0, 10_000_000);
        if (!code) {
            res.status(400).json({ valid: false, error: "Enter a promo code." });
            return;
        }
        if (subtotal == null) {
            res.status(400).json({ valid: false, error: "A valid subtotal is required." });
            return;
        }
        const zone = cleanText(req.body?.zone, 20);
        const shippingInput = intInRange(req.body?.shipping, 0, 100_000);
        const shipping = shippingInput ?? (zone === "outside" ? 120 : 60);
        const { evaluation } = await findAndEvaluateCoupon(code, subtotal, shipping);
        const finalShipping = Math.max(0, shipping - evaluation.shippingDiscount);
        res.json({
            ...evaluation,
            subtotal,
            shipping: finalShipping,
            total: Math.max(0, subtotal - evaluation.discount + finalShipping),
        });
    }
    catch (err) {
        console.error("POST /api/coupons/validate error:", err);
        res.status(500).json({ valid: false, error: "Failed to validate promo code" });
    }
});
export default router;
