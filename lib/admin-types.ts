import type { OrderStatus, PaymentState } from "@/lib/order-status";
import type { AlertState, OrderRecord } from "@/lib/orders";

/** JSON shapes shared by the admin API and its screens. */
export type AdminOrderRow = {
  id: string;
  reference: string;
  createdAt: string;
  name: string;
  city: string;
  total: number;
  method: OrderRecord["method"];
  status: OrderStatus;
  payment: PaymentState;
  /** Null for orders saved before alerts existed. */
  alert: AlertState | null;
};
export type AdminOrderList = {
  orders: AdminOrderRow[];
  total: number;
  page: number;
  pages: number;
};
export type AdminOrder = AdminOrderRow & {
  version: number;
  customer: OrderRecord["customer"];
  lines: OrderRecord["lines"];
  subtotal: number;
  delivery: number;
  paymentReason: string | null;
  /** Null when the order never took units from stock. */
  stock: NonNullable<OrderRecord["stock"]>["state"] | null;
  alertAt: string | null;
  hasReceipt: boolean;
  history: { at: string; by: string; text: string; note: string | null }[];
};
export type AdminStock = {
  products: { id: string; name: string; size: string; quantity: number }[];
};
