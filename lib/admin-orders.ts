import "server-only";
import { AdminError } from "@/lib/admin-api";
import type {
  AdminOrder,
  AdminOrderList,
  AdminOrderRow,
} from "@/lib/admin-types";
import { inTransaction } from "@/lib/db";
import { returnStock } from "@/lib/inventory";
import {
  currentPayment,
  currentStatus,
  legacyStatuses,
  nextPayments,
  nextStatuses,
  paymentLabels,
  statusLabels,
  type OrderStatus,
  type PaymentState,
} from "@/lib/order-status";
import {
  orderRecords,
  type HistoryEntry,
  type OrderRecord,
} from "@/lib/orders";

export const orderPageSize = 20;
const withoutImage = { "receipt.bytes": 0 } as const;

let indexes: Promise<unknown> | undefined;
/** Search reads these keys instead of whole orders, which can hold images. */
async function adminOrderRecords() {
  const orders = await orderRecords();
  indexes ??= orders
    .createIndexes([
      { key: { createdAt: -1, _id: -1 } },
      { key: { status: 1, createdAt: -1 } },
      { key: { reference: 1 } },
      { key: { "customer.name": 1 } },
      { key: { "customer.phone": 1 } },
    ])
    .catch((error) => {
      indexes = undefined;
      throw error;
    });
  await indexes;
  return orders;
}

export function orderFilter(input: {
  q?: string;
  status?: OrderStatus;
  payment?: PaymentState;
}) {
  const conditions: object[] = [];
  if (input.status)
    conditions.push({
      status:
        input.status === "new"
          ? { $in: ["new", ...legacyStatuses] }
          : input.status,
    });
  if (input.payment) {
    // Orders saved before the admin panel have no payment field.
    const unset =
      input.payment === "pending"
        ? "cod"
        : input.payment === "review"
          ? "easypaisa-manual"
          : null;
    conditions.push(
      unset
        ? {
            $or: [
              { "payment.state": input.payment },
              { payment: { $exists: false }, method: unset },
            ],
          }
        : { "payment.state": input.payment },
    );
  }
  const q = input.q?.trim();
  if (q) {
    const text = {
      $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
    const matches: object[] = [{ reference: text }, { "customer.name": text }];
    // Match a mobile number however its country prefix was typed.
    const digits = /^[\d\s+()-]+$/.test(q)
      ? q.replace(/\D/g, "").replace(/^(?:0092|92|0)(?=3)/, "")
      : "";
    if (digits.length >= 3)
      matches.push({ "customer.phone": { $regex: digits } });
    conditions.push({ $or: matches });
  }
  return conditions.length ? { $and: conditions } : {};
}

function row(order: OrderRecord): AdminOrderRow {
  return {
    id: order._id,
    reference: order.reference,
    createdAt: order.createdAt.toISOString(),
    name: order.customer.name,
    city: order.customer.city,
    total: order.total,
    method: order.method,
    status: currentStatus(order.status),
    payment: currentPayment(order.method, order.payment?.state),
    alert: order.alert?.state ?? null,
  };
}

function detail(order: OrderRecord): AdminOrder {
  return {
    ...row(order),
    version: order.version ?? 0,
    customer: order.customer,
    lines: order.lines,
    subtotal: order.subtotal,
    delivery: order.delivery,
    paymentReason: order.payment?.reason ?? null,
    stock: order.stock?.state ?? null,
    alertAt: order.alert?.at.toISOString() ?? null,
    hasReceipt: Boolean(order.receipt),
    history: (order.history ?? []).map((entry) => ({
      at: entry.at.toISOString(),
      by: entry.by,
      text:
        entry.type === "status"
          ? `${statusLabels[entry.from]} → ${statusLabels[entry.to]}`
          : `Payment: ${paymentLabels[entry.from]} → ${paymentLabels[entry.to]}`,
      note:
        [
          entry.note,
          entry.type === "status" && entry.restocked !== undefined
            ? entry.restocked
              ? "Units returned to stock."
              : "Units not returned to stock."
            : undefined,
        ]
          .filter(Boolean)
          .join(" ") || null,
    })),
  };
}

export async function listOrders(input: {
  q?: string;
  status?: OrderStatus;
  payment?: PaymentState;
  page: number;
}): Promise<AdminOrderList> {
  const orders = await adminOrderRecords();
  const filter = orderFilter(input);
  const [found, total] = await Promise.all([
    orders
      .find(filter, { projection: withoutImage })
      .sort({ createdAt: -1, _id: -1 })
      .skip((input.page - 1) * orderPageSize)
      .limit(orderPageSize)
      .toArray(),
    orders.countDocuments(filter),
  ]);
  return {
    orders: found.map(row),
    total,
    page: input.page,
    pages: Math.max(1, Math.ceil(total / orderPageSize)),
  };
}

async function findOrder(id: string) {
  const order = /^[a-f0-9]{64}$/.test(id)
    ? await (
        await orderRecords()
      ).findOne({ _id: id }, { projection: withoutImage })
    : null;
  if (!order) throw new AdminError("Order not found.", 404);
  return order;
}

export async function getOrder(id: string) {
  return detail(await findOrder(id));
}

const stale = () =>
  new AdminError(
    "This order changed since you opened it. Check the latest details and try again.",
    409,
  );

/** Match only the version that was displayed, including unversioned orders. */
function sameVersion(id: string, version: number) {
  return version
    ? { _id: id, version }
    : { _id: id, version: { $in: [0, null] as unknown as number[] } };
}

export async function changeStatus(
  id: string,
  input: { to: OrderStatus; version: number; restock?: boolean },
  admin: string,
) {
  const order = await findOrder(id);
  if ((order.version ?? 0) !== input.version) throw stale();
  const from = currentStatus(order.status);
  if (!nextStatuses(from).includes(input.to))
    throw new AdminError(
      `A ${statusLabels[from].toLowerCase()} order can't be marked ${statusLabels[input.to].toLowerCase()}.`,
      409,
    );
  const reserved =
    order.stock?.state === "reserved" &&
    (input.to === "cancelled" || input.to === "returned")
      ? order.stock.parts
      : null;
  if (reserved && input.to === "returned" && input.restock === undefined)
    throw new AdminError("Choose whether the units go back into stock.", 400);
  // Cancelled units never left the store, so they always go back.
  const restocked =
    reserved && (input.to === "cancelled" || input.restock === true);
  const entry: HistoryEntry = {
    type: "status",
    at: new Date(),
    by: admin,
    from,
    to: input.to,
    ...(reserved ? { restocked: Boolean(restocked) } : {}),
  };
  const orders = await orderRecords();
  // The version check and restock commit together, so units return only once.
  await inTransaction(async (session) => {
    const result = await orders.updateOne(
      sameVersion(id, input.version),
      {
        $set: {
          status: input.to,
          version: input.version + 1,
          ...(reserved
            ? { "stock.state": restocked ? "restocked" : "not-restocked" }
            : {}),
        },
        $push: { history: entry },
      },
      { session },
    );
    if (!result.matchedCount) throw stale();
    if (reserved && restocked) await returnStock(reserved, session);
  });
  return getOrder(id);
}

export async function changePayment(
  id: string,
  input: { to: PaymentState; version: number; reason?: string },
  admin: string,
) {
  const order = await findOrder(id);
  if ((order.version ?? 0) !== input.version) throw stale();
  const from = currentPayment(order.method, order.payment?.state);
  if (!nextPayments(from, currentStatus(order.status)).includes(input.to))
    throw new AdminError(
      input.to === "collected" && from === "pending"
        ? "Mark the order shipped before recording its cash as collected."
        : "That payment change isn't available for this order.",
      409,
    );
  const reason = input.to === "rejected" ? input.reason : undefined;
  const entry: HistoryEntry = {
    type: "payment",
    at: new Date(),
    by: admin,
    from,
    to: input.to,
    ...(reason ? { note: reason } : {}),
  };
  const result = await (
    await orderRecords()
  ).updateOne(sameVersion(id, input.version), {
    $set: {
      payment: { state: input.to, ...(reason ? { reason } : {}) },
      version: input.version + 1,
    },
    $push: { history: entry },
  });
  if (!result.matchedCount) throw stale();
  return getOrder(id);
}
