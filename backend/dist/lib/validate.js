/**
 * Small input sanitize/validation helpers shared by public routes.
 * Rule: never trust req.body types — coerce, trim, cap length, strip
 * angle brackets / control chars from free text that gets stored and
 * later rendered in admin/customer UIs.
 */
export const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
/** Trim, collapse whitespace, strip < > and control chars, cap length. */
export function cleanText(v, max = 200) {
    if (typeof v !== "string")
        return "";
    return v
        .replace(/[\u0000-\u001F\u007F]/g, " ")
        .replace(/[<>]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max);
}
/** Like cleanText but keeps paragraph breaks (review/return/campaign body). */
export function cleanLongText(v, max = 4000) {
    if (typeof v !== "string")
        return "";
    return v
        .replace(/\r\n/g, "\n")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
        .replace(/[<>]/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, max);
}
export function cleanEmail(v) {
    return cleanText(v, 254).toLowerCase();
}
export const emailLooksValid = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
/** Integer in [min, max], or null when not a finite number. */
export function intInRange(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n))
        return null;
    const i = Math.trunc(n);
    return i >= min && i <= max ? i : null;
}
/** Optional non-negative money (BDT integer); undefined = field absent. */
export function optionalMoney(v) {
    if (v === undefined)
        return undefined;
    if (v === null || v === "")
        return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}
export const oneOf = (v, allowed) => typeof v === "string" && allowed.includes(v) ? v : null;
/** Last-9-digits phone comparison (017… vs +88017… both match). */
export function phoneMatches(a, b) {
    const da = a.replace(/\D/g, "");
    const db = b.replace(/\D/g, "");
    return da.length >= 9 && db.length >= 9 && da.slice(-9) === db.slice(-9);
}
