/**
 * Production env fail-safe. In production the API must refuse to start
 * with missing/placeholder secrets or origins instead of silently
 * falling back to insecure defaults (localhost CORS, weak JWT, ...).
 * Development is unchanged: local defaults keep working.
 *
 * Required in production:
 *  - DATABASE_URL   real Postgres URL (not the .env.example placeholder)
 *  - JWT_SECRET     >= 32 chars, not the example placeholder
 *  - FRONTEND_ORIGIN or CORS_ORIGINS   exact frontend origin(s)
 */
export function assertProductionEnv(): void {
  if (process.env.NODE_ENV !== "production") return;

  const problems: string[] = [];

  const databaseUrl = (process.env.DATABASE_URL ?? "").trim();
  if (
    !databaseUrl ||
    databaseUrl.includes("PROJECT_REF") ||
    databaseUrl.includes(":PASSWORD@")
  ) {
    problems.push(
      "DATABASE_URL is missing or still the .env.example placeholder",
    );
  }

  const jwtSecret = (process.env.JWT_SECRET ?? "").trim();
  if (
    jwtSecret.length < 32 ||
    jwtSecret.startsWith("change-me")
  ) {
    problems.push(
      "JWT_SECRET is missing, shorter than 32 chars, or still the example placeholder (generate: openssl rand -hex 32)",
    );
  }

  const origins = (
    process.env.CORS_ORIGINS ??
    process.env.FRONTEND_ORIGIN ??
    ""
  ).trim();
  if (!origins) {
    problems.push(
      "FRONTEND_ORIGIN (or CORS_ORIGINS) is missing — set the exact frontend origin, e.g. https://fabriklo.example.com",
    );
  }

  if (problems.length) {
    throw new Error(
      "Refusing to start in production with unsafe/missing env:\n" +
        problems.map((p) => `  - ${p}`).join("\n") +
        "\nSee backend/.env.example and README-production.md.",
    );
  }
}
