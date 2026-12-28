import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import productsRouter from "./routes/products.js";
import ordersRouter from "./routes/orders.js";
import newsletterRouter from "./routes/newsletter.js";
import authRouter from "./routes/auth.js";
import adminRouter from "./routes/admin.js";
import couponsRouter from "./routes/coupons.js";
import reviewsRouter from "./routes/reviews.js";
import returnsRouter from "./routes/returns.js";
import blogRouter from "./routes/blog.js";
import searchRouter from "./routes/search.js";
import contactRouter from "./routes/contact.js";
import settingsRouter from "./routes/settings.js";
import { assertProductionEnv } from "./lib/env.js";
import { adminCmsRouter, publicContentRouter } from "./routes/cms.js";
import { allowedOrigins, globalLimit } from "./middleware/security.js";

// Fail fast in production on missing DATABASE_URL / JWT_SECRET /
// FRONTEND_ORIGIN instead of booting with insecure defaults.
assertProductionEnv();

const app = express();
const port = Number(process.env.PORT ?? 4000);
const isProd = process.env.NODE_ENV === "production";

// Behind a proxy (Render/Railway/Hostinger/Nginx) set TRUST_PROXY=1 so
// rate limiting sees the real client IP. Never enable without a proxy.
if (process.env.TRUST_PROXY) {
  const hops = Number(process.env.TRUST_PROXY);
  app.set("trust proxy", Number.isFinite(hops) ? hops : process.env.TRUST_PROXY);
}

app.disable("x-powered-by");
app.use(helmet({
  // API serves JSON + SSE only; cross-origin resource policy must not
  // block the separate frontend origin from reading responses.
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: isProd ? undefined : false,
}));

// Strict CORS: only listed origins, with credentials (auth cookie).
// Requests without an Origin (curl, health checks, server-to-server) pass.
const origins = allowedOrigins();
app.use(cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin || origins.includes(origin.replace(/\/$/, ""))) {
      callback(null, true);
      return;
    }
    callback(new Error(`Origin ${origin} is not allowed by CORS`));
  },
}));

// Body limits: small by default; only the admin image-upload route
// (base64 data URL, compressed client-side) gets the large limit.
const bodyLimit = process.env.BODY_LIMIT || "256kb";
const uploadBodyLimit = process.env.UPLOAD_BODY_LIMIT || "12mb";
app.use((req, res, next) => {
  const limit = req.path === "/api/admin/media/upload" ? uploadBodyLimit : bodyLimit;
  express.json({ limit })(req, res, next);
});
app.use(express.urlencoded({ extended: false, limit: bodyLimit }));

// Global rate ceiling (health + SSE stream exempt: long-lived / infra).
app.use((req, res, next) => {
  if (req.path === "/health" || req.path === "/api/admin/notifications/stream") {
    next();
    return;
  }
  globalLimit(req, res, next);
});

app.get("/", (_req, res) => {
  res.json({ ok: true, service: "fabriklo-backend" });
});
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/products", productsRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/newsletter", newsletterRouter);
app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/admin", adminCmsRouter);
app.use("/api/content", publicContentRouter);
app.use("/api/coupons", couponsRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/returns", returnsRouter);
app.use("/api/blog", blogRouter);
app.use("/api/search", searchRouter);
app.use("/api/contact", contactRouter);
app.use("/api/settings", settingsRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found." });
});

// JSON body / CORS / payload errors -> clean JSON, no stack leak.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const e = err as { type?: string; status?: number; message?: string };
  if (e?.type === "entity.too.large") {
    res.status(413).json({ error: "Request body is too large." });
    return;
  }
  if (e?.type === "entity.parse.failed" || err instanceof SyntaxError) {
    res.status(400).json({ error: "Invalid JSON body." });
    return;
  }
  if (e?.message?.includes("not allowed by CORS")) {
    res.status(403).json({ error: "Origin not allowed." });
    return;
  }
  console.error("unhandled error:", err);
  res.status(500).json({ error: "Internal server error." });
});

app.listen(port, () => {
  console.log(`Fabriklo backend listening on http://localhost:${port}`);
  console.log(`CORS origins: ${origins.join(", ")}`);
});
