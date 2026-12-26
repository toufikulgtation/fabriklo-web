import type { GarmentFit, Product } from "./catalog";

/**
 * Shared 300×388 virtual coordinate box used by the rail hanger, FLIP clone,
 * and 360° viewer so collar tops, hooks, and hems align consistently.
 */
export const UNIT_W = 300;
export const UNIT_H = 388;
export const GARMENT_HEIGHT = 305;
export const RAIL_CONTACT_Y = 25;

const DEFAULT_FIT: GarmentFit = {
  ar: 0.96,
  collar: 2,
  apex: 10.5,
  sx: 19,
  sy: 16,
};

export interface GarmentGeometry {
  fit: GarmentFit;
  gw: number;
  gx: number;
  gy: number;
  apexY: number;
  armLX: number;
  armRX: number;
  armY: number;
  /** CSS percentage strings for positioning inside the 300×388 box */
  leftPct: string;
  topPct: string;
  widthPct: string;
}

export function computeGarmentGeom(product: Product): GarmentGeometry {
  const fit = product.fit ?? DEFAULT_FIT;
  const gw = GARMENT_HEIGHT * fit.ar;
  const gx = (UNIT_W - gw) / 2;
  const gy = 64 - (fit.collar / 100) * GARMENT_HEIGHT;
  const apexY = gy + (fit.apex / 100) * GARMENT_HEIGHT;
  const armLX = gx + ((fit.sx + 13) / 100) * gw;
  const armRX = UNIT_W - armLX;
  const armY = gy + ((fit.sy + 7) / 100) * GARMENT_HEIGHT;

  return {
    fit,
    gw,
    gx,
    gy,
    apexY,
    armLX,
    armRX,
    armY,
    leftPct: `${(gx / (UNIT_W / 100)).toFixed(2)}%`,
    topPct: `${(gy / (UNIT_H / 100)).toFixed(2)}%`,
    widthPct: `${(gw / (UNIT_W / 100)).toFixed(2)}%`,
  };
}

export function getBackTint(product: Product): string {
  return product.backTint ?? product.colourHex;
}

/**
 * Generates an inline SVG string for the hanger — used only by the
 * lightweight FLIP flight clone that animates between rail and viewer.
 */
export function hangerSvgMarkup(product: Product): string {
  const g = computeGarmentGeom(product);
  const n = (v: number) => v.toFixed(1);
  return `<svg class="hanger" viewBox="0 0 300 388" aria-hidden="true">
    <path class="arm" d="M150 ${n(g.apexY)} L${n(g.armLX)} ${n(g.armY)}"/>
    <path class="arm" d="M150 ${n(g.apexY)} L${n(g.armRX)} ${n(g.armY)}"/>
    <path class="hook" d="M150 ${n(g.apexY)} L150 48 C150 34 143 24 132 24 C119 24 112 35 117 46 C121 55 131 58 138 52"/>
    <circle class="joint" cx="150" cy="${n(g.apexY)}" r="5.5"/>
  </svg>`;
}

export function unitMarkup(product: Product): string {
  const g = computeGarmentGeom(product);
  return `${hangerSvgMarkup(product)}<img class="garment" src="${product.img}" alt="${product.name}" draggable="false" style="left:${g.leftPct};top:${g.topPct};width:${g.widthPct}">`;
}
