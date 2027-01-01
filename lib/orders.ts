import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type mongoose from "mongoose";
import type {
  CheckoutCustomer,
  PaymentMethod,
  ReceiptMimeType,
} from "@/lib/checkout";
import { connectDB } from "@/lib/db";
import { getEnv } from "@/lib/env";
import type { StockPart } from "@/lib/inventory";
import type {
  OrderStatus,
  PaymentState,
  StoredStatus,
} from "@/lib/order-status";

export const receiptLifetime = 7 * 24 * 60 * 60 * 1000;

export type HistoryEntry = {
  at: Date;
  by: string;
  note?: string;
} & (
  | { type: "status"; from: OrderStatus; to: OrderStatus; restocked?: boolean }
  | { type: "payment"; from: PaymentState; to: PaymentState }
);
export type AlertState = "pending" | "sending" | "sent" | "failed" | "disabled";

/** Optional workflow fields are absent on orders saved before the admin panel. */
export type OrderRecord = {
  _id: string;
  reference: string;
  requestHash: string;
  method: PaymentMethod;
  status: StoredStatus;
  /** Incremented by each admin change to detect stale screens. */
  version?: number;
  payment?: { state: PaymentState; reason?: string };
  /** The units this order took from inventory and what became of them. */
  stock?: {
    state: "reserved" | "restocked" | "not-restocked";
    parts: StockPart[];
  };
  history?: HistoryEntry[];
  alert?: { state: AlertState; at: Date };
  customer: CheckoutCustomer & { city: string; address: string };
  lines: { id: string; name: string; quantity: number; unitPaisa: number }[];
  subtotal: number;
  delivery: number;
  total: number;
  createdAt: Date;
  receipt?: { mimeType: ReceiptMimeType; bytes: mongoose.mongo.Binary };
  whatsappNotification?:
    | { state: "sending"; startedAt: Date }
    | { state: "accepted"; messageId: string }
    | { state: "uncertain" };
};

export async function orderRecords() {
  const { connection } = await connectDB();
  if (!connection.db) throw new Error("Order storage is unavailable.");
  return connection.db.collection<OrderRecord>("checkout_orders");
}

function receiptKey(orderId: string) {
  return createHmac("sha256", getEnv().JWT_SECRET)
    .update("checkout-receipt:" + orderId)
    .digest("hex");
}

export function receiptPath(orderId: string) {
  return `/api/orders/receipt/${orderId}?key=${receiptKey(orderId)}`;
}

export function validReceiptKey(orderId: string, suppliedKey: string | null) {
  if (
    !/^[a-f0-9]{64}$/.test(orderId) ||
    !suppliedKey ||
    !/^[a-f0-9]{64}$/.test(suppliedKey)
  ) {
    return false;
  }
  return timingSafeEqual(
    Buffer.from(receiptKey(orderId), "hex"),
    Buffer.from(suppliedKey, "hex"),
  );
}
