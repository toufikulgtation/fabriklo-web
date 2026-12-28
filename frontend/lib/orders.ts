import { ApiError } from "./auth";
import { apiUrl } from "./api";
import type { BagItem } from "./catalog";
import type { StoredOrder } from "./store";

export interface BackendOrder {
  orderCode: string; customerName: string; phone: string; address: string;
  zone: "dhaka" | "outside"; paymentMethod: string; total: number;
  status: string; createdAt: string;
  items: Array<{ productId: string; variantId?: string | null; colour?: string | null; price?: number; size: BagItem["size"]; qty: number }>;
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Order placed", CONFIRMED: "Confirmed", SHIPPED: "On the way",
  DELIVERED: "Delivered", CANCELLED: "Cancelled",
};

export function toStoredOrder(o: BackendOrder): StoredOrder {
  return {
    orderId: o.orderCode, name: o.customerName, phone: o.phone, address: o.address,
    zone: o.zone, payment: o.paymentMethod, total: o.total,
    items: o.items.map((i) => ({
      id: i.productId, size: i.size, qty: i.qty,
      ...(i.variantId ? { variantId: i.variantId } : {}),
      ...(i.colour ? { colour: i.colour } : {}),
      ...(typeof i.price === "number" ? { price: i.price } : {}),
    })),
    placedAt: o.createdAt, status: STATUS_LABEL[o.status] ?? o.status,
  };
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...init, credentials: "include",
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError("Cannot reach the server. Your order was NOT placed — check the backend is running and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(data.error ?? "Order failed. Try again.");
  return data;
}

export async function createOrder(body: {
  customerName: string; phone: string; email?: string; zone: string; address: string;
  note?: string; paymentMethod: string; promoCode?: string; items: BagItem[];
}): Promise<StoredOrder> {
  const payload = {
    ...body,
    items: body.items.map((i) => ({
      id: i.id, productId: i.id, variantId: i.variantId,
      size: i.size, colour: i.colour, qty: i.qty,
    })),
  };
  const data = await call<{ order: BackendOrder }>("/api/orders", { method: "POST", body: JSON.stringify(payload) });
  return toStoredOrder(data.order);
}

export async function trackOrder(code: string, phone: string): Promise<StoredOrder> {
  const q = `?phone=${encodeURIComponent(phone.trim())}`;
  const data = await call<{ order: BackendOrder }>(`/api/orders/${encodeURIComponent(code.trim().toUpperCase())}${q}`);
  return toStoredOrder(data.order);
}
