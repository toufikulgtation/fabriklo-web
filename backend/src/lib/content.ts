import { prisma } from "./prisma.js";
import {
  CONTENT_DEFAULTS,
  CONTENT_KEYS,
  contentSettingKey,
  isContentKey,
  type ContentKey,
} from "./content-defaults.js";

/**
 * Site-content storage on top of the existing StoreSetting table
 * (key = "content:<key>", value = JSON string). Known keys fall back to
 * CONTENT_DEFAULTS so the homepage renders identically before any admin
 * edit or seed run. Custom keys (pattern-checked by the route) are stored
 * the same way and exposed publicly — they are site copy, admin-written.
 */

export const CONTENT_KEY_PATTERN = /^[a-z][a-z0-9-]{1,40}$/;

const MAX_DEPTH = 6;
const MAX_ARRAY = 100;
const MAX_STRING = 2000;
export const MAX_CONTENT_BYTES = 64 * 1024;

/**
 * Recursively sanitize a JSON value for storage: strip control chars and
 * angle brackets from strings (content is copy/URLs, never HTML), cap
 * string/array/depth sizes, drop non-JSON types. Returns undefined for a
 * value that cannot be stored.
 */
export function sanitizeContentValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return undefined;
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string") {
    return value
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/[<>]/g, "")
      .slice(0, MAX_STRING);
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value.slice(0, MAX_ARRAY)) {
      const clean = sanitizeContentValue(item, depth + 1);
      if (clean !== undefined) out.push(clean);
    }
    return out;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!/^[A-Za-z][A-Za-z0-9_-]{0,60}$/.test(k)) continue;
      const clean = sanitizeContentValue(v, depth + 1);
      if (clean !== undefined) out[k] = clean;
    }
    return out;
  }
  return undefined;
}

function parseStored(raw: string | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

export interface ContentEntry {
  key: string;
  value: unknown;
  source: "stored" | "default";
  updatedAt: Date | null;
}

/** One content block: stored override, else the homepage default. */
export async function readContent(key: string): Promise<ContentEntry | null> {
  const row = await prisma.storeSetting.findUnique({
    where: { key: contentSettingKey(key) },
  });
  const stored = parseStored(row?.value);
  if (stored !== undefined) {
    return { key, value: stored, source: "stored", updatedAt: row?.updatedAt ?? null };
  }
  if (isContentKey(key)) {
    return { key, value: CONTENT_DEFAULTS[key], source: "default", updatedAt: null };
  }
  return null;
}

/** All known blocks (defaults merged) + any stored custom blocks. */
export async function readAllContent(): Promise<ContentEntry[]> {
  const rows = await prisma.storeSetting.findMany({
    where: { key: { startsWith: "content:" } },
    orderBy: { key: "asc" },
  });
  const byKey = new Map<string, ContentEntry>();
  for (const row of rows) {
    const key = row.key.slice("content:".length);
    const stored = parseStored(row.value);
    if (stored !== undefined) {
      byKey.set(key, { key, value: stored, source: "stored", updatedAt: row.updatedAt });
    }
  }
  for (const key of CONTENT_KEYS) {
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        value: CONTENT_DEFAULTS[key as ContentKey],
        source: "default",
        updatedAt: null,
      });
    }
  }
  const known = CONTENT_KEYS.filter((k) => byKey.has(k)).map((k) => byKey.get(k)!);
  const custom = [...byKey.values()]
    .filter((e) => !isContentKey(e.key))
    .sort((a, b) => a.key.localeCompare(b.key));
  return [...known, ...custom];
}

export async function writeContent(key: string, value: unknown): Promise<ContentEntry> {
  const row = await prisma.storeSetting.upsert({
    where: { key: contentSettingKey(key) },
    create: { key: contentSettingKey(key), value: JSON.stringify(value) },
    update: { value: JSON.stringify(value) },
  });
  return { key, value, source: "stored", updatedAt: row.updatedAt };
}

export async function deleteContent(key: string): Promise<boolean> {
  const { count } = await prisma.storeSetting.deleteMany({
    where: { key: contentSettingKey(key) },
  });
  return count > 0;
}
