import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { clearAuthCookie, emailOk, hashOtp, hashPassword, makeOtp, normalizePhone, phoneOk, publicUser, sendOtpSms, setAuthCookie, signToken, verifyPassword, } from "../lib/auth.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { authLimit, otpLimit } from "../middleware/security.js";
const router = Router();
async function issueOtp(phone, purpose) {
    const code = makeOtp();
    await prisma.otpCode.deleteMany({ where: { phone, purpose, usedAt: null } });
    await prisma.otpCode.create({
        data: { phone, purpose, codeHash: hashOtp(phone, code), expiresAt: new Date(Date.now() + 5 * 60 * 1000) },
    });
    await sendOtpSms(phone, code);
}
async function checkOtp(phone, purpose, code) {
    const row = await prisma.otpCode.findFirst({
        where: { phone, purpose, usedAt: null }, orderBy: { createdAt: "desc" },
    });
    if (!row)
        return "No code found. Request a new code.";
    if (row.expiresAt < new Date())
        return "Code expired. Request a new code.";
    if (row.attempts >= 5)
        return "Too many wrong attempts. Request a new code.";
    if (row.codeHash !== hashOtp(phone, code)) {
        await prisma.otpCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
        return "Wrong code. Check and try again.";
    }
    await prisma.otpCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    return null;
}
// POST /api/auth/register {name, phone, email, password} -> sends OTP, account created unverified
router.post("/register", authLimit, async (req, res) => {
    try {
        const name = String(req.body?.name ?? "").trim();
        const phone = normalizePhone(String(req.body?.phone ?? ""));
        const email = String(req.body?.email ?? "").trim().toLowerCase() || null;
        const password = String(req.body?.password ?? "");
        if (name.length < 3) {
            res.status(400).json({ error: "Please enter your full name." });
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
        const existing = await prisma.user.findFirst({ where: { OR: [{ phone }, ...(email ? [{ email }] : [])] } });
        if (existing?.phoneVerified) {
            res.status(409).json({ error: "An account with this phone/email already exists. Please sign in." });
            return;
        }
        const passwordHash = await hashPassword(password);
        if (existing) {
            await prisma.user.update({ where: { id: existing.id }, data: { name, phone, email, passwordHash } });
        }
        else {
            await prisma.user.create({ data: { name, phone, email, passwordHash } });
        }
        await issueOtp(phone, "register");
        res.status(201).json({ ok: true, phone, message: "Code sent to your mobile number." });
    }
    catch (err) {
        console.error("register", err);
        res.status(500).json({ error: "Could not create account. Try again." });
    }
});
// POST /api/auth/otp/verify {phone, code} -> verifies + signs in
router.post("/otp/verify", otpLimit, async (req, res) => {
    try {
        const phone = normalizePhone(String(req.body?.phone ?? ""));
        const code = String(req.body?.code ?? "").replace(/\D/g, "");
        if (!phoneOk(phone) || code.length !== 6) {
            res.status(400).json({ error: "Enter the 6-digit code." });
            return;
        }
        const err = await checkOtp(phone, "register", code);
        if (err) {
            res.status(400).json({ error: err });
            return;
        }
        const user = await prisma.user.update({ where: { phone }, data: { phoneVerified: true } });
        setAuthCookie(res, signToken(user));
        res.json({ user: publicUser(user) });
    }
    catch (err) {
        console.error("otp verify", err);
        res.status(500).json({ error: "Verification failed. Try again." });
    }
});
// POST /api/auth/otp/resend {phone}
router.post("/otp/resend", otpLimit, async (req, res) => {
    try {
        const phone = normalizePhone(String(req.body?.phone ?? ""));
        if (!phoneOk(phone)) {
            res.status(400).json({ error: "Enter a valid mobile number." });
            return;
        }
        const user = await prisma.user.findUnique({ where: { phone } });
        if (user && !user.phoneVerified)
            await issueOtp(phone, "register");
        res.json({ ok: true, message: "If an unverified account exists, a new code was sent." });
    }
    catch (err) {
        console.error("otp resend", err);
        res.status(500).json({ error: "Could not send code." });
    }
});
// POST /api/auth/login {identifier (phone|email), password}
router.post("/login", authLimit, async (req, res) => {
    try {
        const id = String(req.body?.identifier ?? "").trim();
        const password = String(req.body?.password ?? "");
        const user = emailOk(id)
            ? await prisma.user.findUnique({ where: { email: id.toLowerCase() } })
            : await prisma.user.findUnique({ where: { phone: normalizePhone(id) } });
        if (!user || !(await verifyPassword(password, user.passwordHash))) {
            res.status(401).json({ error: "Wrong phone/email or password." });
            return;
        }
        if (!user.phoneVerified) {
            res.status(403).json({ error: "Verify your mobile number first.", code: "UNVERIFIED", phone: user.phone });
            return;
        }
        setAuthCookie(res, signToken(user));
        res.json({ user: publicUser(user) });
    }
    catch (err) {
        console.error("login", err);
        res.status(500).json({ error: "Sign in failed. Try again." });
    }
});
// POST /api/auth/forgot {phone} -> reset OTP
router.post("/forgot", otpLimit, async (req, res) => {
    try {
        const phone = normalizePhone(String(req.body?.phone ?? ""));
        if (!phoneOk(phone)) {
            res.status(400).json({ error: "Enter your registered mobile number." });
            return;
        }
        const user = await prisma.user.findUnique({ where: { phone } });
        if (user?.phoneVerified)
            await issueOtp(phone, "reset");
        res.json({ ok: true, message: "If this number is registered, a reset code was sent." });
    }
    catch (err) {
        console.error("forgot", err);
        res.status(500).json({ error: "Could not send reset code." });
    }
});
// POST /api/auth/reset {phone, code, password}
router.post("/reset", otpLimit, async (req, res) => {
    try {
        const phone = normalizePhone(String(req.body?.phone ?? ""));
        const code = String(req.body?.code ?? "").replace(/\D/g, "");
        const password = String(req.body?.password ?? "");
        if (password.length < 6) {
            res.status(400).json({ error: "Password must be at least 6 characters." });
            return;
        }
        const err = await checkOtp(phone, "reset", code);
        if (err) {
            res.status(400).json({ error: err });
            return;
        }
        const user = await prisma.user.update({ where: { phone }, data: { passwordHash: await hashPassword(password) } });
        setAuthCookie(res, signToken(user));
        res.json({ user: publicUser(user) });
    }
    catch (err) {
        console.error("reset", err);
        res.status(500).json({ error: "Reset failed. Try again." });
    }
});
router.get("/me", requireAuth, async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) {
        res.status(401).json({ error: "Please sign in." });
        return;
    }
    res.json({ user: publicUser(user) });
});
router.post("/logout", (_req, res) => { clearAuthCookie(res); res.json({ ok: true }); });
// PATCH /api/auth/profile {name, email, addressLabel, addressName, addressPhone, addressZone, address}
router.patch("/profile", requireAuth, async (req, res) => {
    try {
        const b = req.body ?? {};
        const data = {};
        if (b.name !== undefined) {
            if (String(b.name).trim().length < 3) {
                res.status(400).json({ error: "Please enter your full name." });
                return;
            }
            data.name = String(b.name).trim();
        }
        if (b.email !== undefined) {
            const email = String(b.email).trim().toLowerCase() || null;
            if (email && !emailOk(email)) {
                res.status(400).json({ error: "Enter a valid email address." });
                return;
            }
            data.email = email;
        }
        for (const k of ["addressLabel", "addressName", "addressPhone", "address"]) {
            if (b[k] !== undefined)
                data[k] = String(b[k]).trim() || null;
        }
        if (b.addressZone !== undefined) {
            if (!["dhaka", "outside"].includes(b.addressZone)) {
                res.status(400).json({ error: "Invalid delivery zone." });
                return;
            }
            data.addressZone = b.addressZone;
        }
        const user = await prisma.user.update({ where: { id: req.userId }, data });
        res.json({ user: publicUser(user) });
    }
    catch (err) {
        if (typeof err === "object" && err && "code" in err && err.code === "P2002") {
            res.status(409).json({ error: "That email is already used by another account." });
            return;
        }
        console.error("profile", err);
        res.status(500).json({ error: "Could not save profile." });
    }
});
// GET /api/auth/my-orders -> orders matching account phone/email + linked userId
router.get("/my-orders", requireAuth, async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) {
        res.status(401).json({ error: "Please sign in." });
        return;
    }
    const orders = await prisma.order.findMany({
        where: { OR: [{ userId: user.id }, { phone: user.phone }, ...(user.email ? [{ email: user.email }] : [])] },
        include: { items: { include: { product: true } } },
        orderBy: { createdAt: "desc" },
    });
    res.json({ orders });
});
// POST /api/auth/change-password {currentPassword, newPassword}
router.post("/change-password", requireAuth, authLimit, async (req, res) => {
    try {
        const current = String(req.body?.currentPassword ?? "");
        const next = String(req.body?.newPassword ?? "");
        if (next.length < 6) {
            res.status(400).json({ error: "New password must be at least 6 characters." });
            return;
        }
        const user = await prisma.user.findUnique({ where: { id: req.userId } });
        if (!user) {
            res.status(401).json({ error: "Please sign in." });
            return;
        }
        if (!(await verifyPassword(current, user.passwordHash))) {
            res.status(400).json({ error: "Current password is wrong." });
            return;
        }
        await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
        res.json({ ok: true, message: "Password changed." });
    }
    catch (err) {
        console.error("change-password", err);
        res.status(500).json({ error: "Could not change password." });
    }
});
// Admin check example: GET /api/auth/admin/ping
router.get("/admin/ping", requireAuth, requireAdmin, (_req, res) => res.json({ ok: true, role: "admin" }));
export default router;
