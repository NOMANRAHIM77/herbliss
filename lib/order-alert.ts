import "server-only";
import { getEnv } from "@/lib/env";
import { sendStoreOrderAlert } from "@/lib/mail";
import { orderRecords, type AlertState } from "@/lib/orders";

/**
 * Email the store about a saved order. Runs after the customer's response, so
 * it never throws; the outcome is recorded on the order for the admin.
 */
export async function sendOrderAlert(id: string): Promise<void> {
  try {
    const orders = await orderRecords();
    // Claim the alert first so it can never be sent twice.
    const order = await orders.findOneAndUpdate(
      { _id: id, "alert.state": "pending" },
      { $set: { alert: { state: "sending", at: new Date() } } },
      { returnDocument: "after", projection: { "receipt.bytes": 0 } },
    );
    if (!order) return;

    let state: AlertState = "disabled";
    if (getEnv().ENABLE_EMAIL) {
      state = await sendStoreOrderAlert({
        id: order._id,
        reference: order.reference,
        method: order.method,
        total: order.total,
        items: order.lines.map(({ id, quantity }) => ({ id, quantity })),
      }).then(
        () => "sent" as const,
        () => "failed" as const,
      );
    }
    await orders.updateOne(
      { _id: id },
      { $set: { alert: { state, at: new Date() } } },
    );
  } catch {
    console.error("[orders] alert_outcome_not_recorded");
  }
}
