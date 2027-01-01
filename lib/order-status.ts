/** Order and payment workflow rules shared by the server and the admin screens. */
export const orderStatuses = [
  "new",
  "confirmed",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
] as const;
export type OrderStatus = (typeof orderStatuses)[number];

/** Written by orders saved before the admin panel existed; read as "new". */
export const legacyStatuses = [
  "awaiting-confirmation",
  "awaiting-payment-review",
] as const;
export type StoredStatus = OrderStatus | (typeof legacyStatuses)[number];

export const paymentStates = [
  "pending",
  "collected",
  "review",
  "approved",
  "rejected",
] as const;
export type PaymentState = (typeof paymentStates)[number];
type Method = "cod" | "easypaisa-manual";

export const statusLabels: Record<OrderStatus, string> = {
  new: "New",
  confirmed: "Confirmed",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};
export const paymentLabels: Record<PaymentState, string> = {
  pending: "COD pending",
  collected: "COD collected",
  review: "Awaiting review",
  approved: "Approved",
  rejected: "Rejected",
};

const statusSteps: Record<OrderStatus, readonly OrderStatus[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

export function currentStatus(stored: StoredStatus): OrderStatus {
  return orderStatuses.find((status) => status === stored) ?? "new";
}

export function currentPayment(
  method: Method,
  stored?: PaymentState,
): PaymentState {
  return stored ?? (method === "cod" ? "pending" : "review");
}

export function nextStatuses(status: OrderStatus) {
  return statusSteps[status];
}

/** Decisions stay correctable: a mistaken tap must not strand an order. */
export function nextPayments(
  payment: PaymentState,
  status: OrderStatus,
): readonly PaymentState[] {
  switch (payment) {
    case "pending":
      // The courier can only hold cash for an order that has left the store.
      return status === "shipped" || status === "delivered"
        ? ["collected"]
        : [];
    case "collected":
      return ["pending"];
    case "review":
      return ["approved", "rejected"];
    case "approved":
      return ["rejected"];
    case "rejected":
      return ["approved"];
  }
}
