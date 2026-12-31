import { prisma } from "./prisma.js";
/**
 * In-process Server-Sent Events hub for the admin panel.
 * One backend instance = one hub. If the API is ever scaled to multiple
 * instances, swap this for Redis pub/sub (or Supabase Realtime) so an
 * order placed on instance A still reaches admins connected to instance B.
 */
const clients = new Set();
export function addAdminClient(res) {
    clients.add(res);
}
export function removeAdminClient(res) {
    clients.delete(res);
}
export function adminClientCount() {
    return clients.size;
}
/** Push one SSE event to every connected admin. Dead sockets are dropped. */
export function emitAdminEvent(event, data) {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) {
        try {
            res.write(frame);
        }
        catch {
            clients.delete(res);
        }
    }
}
/**
 * Persist an AdminNotification row for a new order, then broadcast it live
 * to connected admins. Best-effort: never throws into the checkout flow.
 */
export async function notifyNewOrder(order) {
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
    }
    catch (err) {
        console.error("new-order notification failed:", err);
    }
}
/** Persist + broadcast a generic admin notification. Best-effort, never throws. */
export async function notifyAdmin(title, body, kind = "info", link) {
    try {
        const notification = await prisma.adminNotification.create({
            data: { title, body, kind, link: link ?? null },
        });
        const unread = await prisma.adminNotification.count({ where: { read: false } });
        emitAdminEvent("notification", { notification, unread });
    }
    catch (err) {
        console.error("admin notification failed:", err);
    }
}
