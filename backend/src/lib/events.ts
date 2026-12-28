import type { Response } from "express";
import { prisma } from "./prisma.js";

/**
 * In-process Server-Sent Events hub for the admin panel.
 * One backend instance = one hub. If the API is ever scaled to multiple
 * instances, swap this for Redis pub/sub (or Supabase Realtime) so an
 * order placed on instance A still reaches admins connected to instance B.
 */
const clients = new Set<Response>();

export function addAdminClient(res: Response): void {
  clients.add(res);
}

export function removeAdminClient(res: Response): void {
  clients.delete(res);
}

export function adminClientCount(): number {
  return clients.size;
}

/** Push one SSE event to every connected admin. Dead sockets are dropped. */
export function emitAdminEvent(event: string, data: unknown): void {
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(frame);
    } catch {
      clients.delete(res);
    }
  }
}

export interface OrderNotificationInput {
  id: string;
  orderCode: string;
  customerName: string;
  total: number;
  items?: Array<{ qty: number }>;
}

/**
 * Persist an AdminNotification row for a new order, then broadcast it live
 * to connected admins. Best-effort: never throws into the checkout flow.
 */
export async function notifyNewOrder(order: OrderNotificationInput): Promise<void> {
  try {
    const pieces = (order.items ?? []).reduce((sum, i) => sum + (i.qty || 0), 0);
    const title = `New order #${order.orderCode}`;
    const body = `${order.customerName} · ৳${order.total.toLocaleString("en-IN")}${pieces ? ` · ${pieces} piece${pieces === 1 ? "" : "s"}` : ""}`;
    const notification = await prisma.adminNotification.create({
      data: { title, body, kind: "order", link: `/admin/orders/${order.id}` },
    });
    const unread = await prisma.adminNotification.count({ where: { read: false } });
    emitAdminEvent("notification", {
      notification,
      unread,
      order: {
        id: order.id,
        orderCode: order.orderCode,
        customerName: order.customerName,
        total: order.total,
      },
    });
  } catch (err) {
    console.error("new-order notification failed:", err);
  }
}

/** Persist + broadcast a generic admin notification. Best-effort, never throws. */
export async function notifyAdmin(
  title: string,
  body: string,
  kind = "info",
  link?: string,
): Promise<void> {
  try {
    const notification = await prisma.adminNotification.create({
      data: { title, body, kind, link: link ?? null },
    });
    const unread = await prisma.adminNotification.count({ where: { read: false } });
    emitAdminEvent("notification", { notification, unread });
  } catch (err) {
    console.error("admin notification failed:", err);
  }
}
