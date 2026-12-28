// Homepage feature flags — flip to true to re-enable a section.
// Code for these sections stays intact; they are only hidden for now
// (management decision, 28 Dec 2026).
export const FEATURES = {
  /** 3D Outlet — shutter / 3D walkable store (UnzipStoreSection + StepInside) */
  threeDOutlet: false,
  /** Shop the Look section */
  shopTheLook: false,
} as const;
