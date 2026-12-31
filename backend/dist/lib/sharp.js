let cached = null;
export async function loadSharp() {
    if (!cached) {
        const mod = await import("sharp");
        cached = mod.default;
    }
    return cached;
}
