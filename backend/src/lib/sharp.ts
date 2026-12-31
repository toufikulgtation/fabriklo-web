// Lazy sharp loader. sharp ships a native binary; on shared hosting
// (cPanel/CloudLinux) the platform binary can be missing after an
// install that omitted optional dependencies, and a top-level
// `import sharp from "sharp"` would then crash the whole API at boot
// — including /health. Loading it on first image use keeps the API
// up; only image upload/cutout fail, with a clear error, if the
// binary is unavailable.
type SharpFactory = typeof import("sharp");

let cached: SharpFactory | null = null;

export async function loadSharp(): Promise<SharpFactory> {
  if (!cached) {
    const mod = await import("sharp");
    cached = mod.default;
  }
  return cached;
}
