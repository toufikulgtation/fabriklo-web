export const ALL_SIZES = ["S", "M", "L", "XL"];
/** "S,M,L,XL" (Product.sizes) -> ["S","M","L","XL"], invalid entries dropped. */
export function parseSizes(sizes) {
    const list = (sizes ?? "")
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter((s) => ALL_SIZES.includes(s));
    return list.length ? [...new Set(list)] : [...ALL_SIZES];
}
/** Deterministic SKU, e.g. FAB-HOODIE-MIDNIGHT-NAVY-M. Colour part omitted when single-colour. */
export function variantSku(productId, colour, size, multiColour = false) {
    const clean = (v) => v.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
    const parts = ["FAB", clean(productId)];
    if (multiColour)
        parts.push(clean(colour));
    parts.push(clean(size));
    return parts.filter(Boolean).join("-");
}
/** Split a product-level stock across sizes, remainder to the middle sizes. */
export function splitStock(total, count) {
    if (count <= 0)
        return [];
    const base = Math.floor(Math.max(0, total) / count);
    const rest = Math.max(0, total) - base * count;
    return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0));
}
export function variantView(v, product) {
    return {
        ...v,
        stock: Math.max(0, v.stock),
        effectivePrice: v.price ?? product.price,
        effectiveComparePrice: v.comparePrice ?? product.comparePrice,
    };
}
/**
 * Public product shape: additive only. When active variants exist,
 * `stock` becomes the variant sum (so existing frontend stock checks stay
 * correct) and `productStock` keeps the legacy product-level number.
 */
export function productWithVariants(product) {
    const variants = (product.variants ?? [])
        .filter((v) => v.active)
        .sort((a, b) => a.colour.localeCompare(b.colour) ||
        ALL_SIZES.indexOf(a.size) - ALL_SIZES.indexOf(b.size))
        .map((v) => variantView(v, product));
    const variantStock = variants.reduce((sum, v) => sum + v.stock, 0);
    const hasVariants = variants.length > 0;
    return {
        ...product,
        variants,
        hasVariants,
        productStock: Math.max(0, product.stock),
        variantStock,
        stock: hasVariants ? variantStock : Math.max(0, product.stock),
        colours: [...new Set(variants.map((v) => v.colour))],
        availableSizes: hasVariants
            ? [...new Set(variants.filter((v) => v.stock > 0).map((v) => v.size))]
            : parseSizes(product.sizes),
    };
}
