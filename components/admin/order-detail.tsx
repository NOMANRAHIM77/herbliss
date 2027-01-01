"use client";
import Link from "next/link";
import { useState } from "react";
import {
  alertLabels,
  cardClass,
  ConfirmDialog,
  fieldClass,
  LoadState,
  StateBadge,
} from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import {
  adminRequest,
  AdminRequestError,
  formatDate,
  useAdminData,
} from "@/lib/admin-client";
import type { AdminOrder } from "@/lib/admin-types";
import {
  nextPayments,
  nextStatuses,
  statusLabels,
  type OrderStatus,
  type PaymentState,
} from "@/lib/order-status";
import { cn, formatPrice } from "@/lib/utils";

const statusActions: Record<OrderStatus, string> = {
  new: "New",
  confirmed: "Confirm order",
  packed: "Mark packed",
  shipped: "Mark shipped",
  delivered: "Mark delivered",
  cancelled: "Cancel order",
  returned: "Mark returned",
};
const paymentActions: Record<PaymentState, string> = {
  pending: "Undo: cash not collected",
  collected: "Mark cash collected",
  review: "Review",
  approved: "Approve payment",
  rejected: "Reject payment",
};
const stockText = {
  reserved: "Units for this order were taken from stock.",
  restocked: "Units for this order went back into stock.",
  "not-restocked": "Units for this order were not returned to stock.",
};
type Change =
  { kind: "status"; to: OrderStatus } | { kind: "payment"; to: PaymentState };

export function OrderDetail({ id }: { id: string }) {
  const {
    data: order,
    setData,
    error,
    reload,
  } = useAdminData<AdminOrder>("/orders/" + id);
  const [change, setChange] = useState<Change | null>(null);
  const [message, setMessage] = useState({ text: "", failed: false });
  const [imageFailed, setImageFailed] = useState(false);
  if (!order || error)
    return <LoadState error={error} retry={reload} label="order" />;

  async function save(body: object) {
    if (!order || !change) return;
    setMessage({ text: "", failed: false });
    try {
      setData(
        await adminRequest<AdminOrder>(`/orders/${id}/${change.kind}`, {
          to: change.to,
          version: order.version,
          ...body,
        }),
      );
      setMessage({ text: "Order updated.", failed: false });
    } catch (failure) {
      if (failure instanceof AdminRequestError && failure.status === 409) {
        // Show the current order rather than leaving a stale dialog open.
        setMessage({ text: failure.message, failed: true });
        reload();
        return;
      }
      throw failure;
    }
  }

  const statuses = nextStatuses(order.status);
  const payments = nextPayments(order.payment, order.status);
  const unpaidTransfer =
    order.method === "easypaisa-manual" && order.payment !== "approved";
  const alert = order.alert && alertLabels[order.alert];
  const phone = order.customer.phone.replace(/^(?:\+92|0092|92|0)/, "92");

  return (
    <>
      <p
        role="status"
        className={cn(
          "mb-4 text-sm empty:hidden",
          message.failed ? "text-destructive" : "text-success",
        )}
      >
        {message.text}
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className={cardClass} aria-labelledby="order-status">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="order-status" className="font-semibold">
                Order status
              </h2>
              <StateBadge state={order.status} />
            </div>
            <p className="text-muted-foreground mt-2 text-sm">
              Placed {formatDate(order.createdAt)}
            </p>
            {statuses.length ? (
              <div className="mt-5 flex flex-wrap gap-3">
                {statuses.map((to) => (
                  <Button
                    key={to}
                    variant={
                      to === "cancelled" || to === "returned"
                        ? "outline"
                        : "default"
                    }
                    onClick={() => setChange({ kind: "status", to })}
                  >
                    {statusActions[to]}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground mt-3 text-sm">
                This order is closed.
              </p>
            )}
          </section>

          <section className={cardClass} aria-labelledby="order-payment">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="order-payment" className="font-semibold">
                Payment
              </h2>
              <StateBadge state={order.payment} />
            </div>
            <p className="mt-2 text-sm">
              {order.method === "cod"
                ? "Cash on delivery"
                : "Manual Easypaisa transfer"}{" "}
              · <strong>{formatPrice(order.total)}</strong>
            </p>
            {order.paymentReason && (
              <p className="mt-2 text-sm break-words">
                Reason: {order.paymentReason}
              </p>
            )}
            {order.hasReceipt && (
              <div className="mt-4">
                {imageFailed ? (
                  <p className="text-warning text-sm">
                    This screenshot can&apos;t be displayed. The file may be
                    damaged or not a real image.
                  </p>
                ) : (
                  <a
                    href={`/api/admin/orders/${id}/receipt`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand-deep inline-block text-sm underline"
                  >
                    {/* The private image needs the session cookie. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/admin/orders/${id}/receipt`}
                      alt="Customer's payment screenshot"
                      className="bg-muted mb-2 max-h-96 min-h-16 max-w-full min-w-16 rounded-lg border object-contain"
                      onError={() => setImageFailed(true)}
                    />
                    Open full size
                  </a>
                )}
                <p className="text-muted-foreground mt-2 text-xs leading-5">
                  Check your Easypaisa account before approving. A screenshot
                  alone doesn&apos;t prove payment.
                </p>
              </div>
            )}
            {payments.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-3">
                {payments.map((to) => (
                  <Button
                    key={to}
                    variant={
                      to === "rejected" || to === "pending"
                        ? "outline"
                        : "default"
                    }
                    onClick={() => setChange({ kind: "payment", to })}
                  >
                    {paymentActions[to]}
                  </Button>
                ))}
              </div>
            )}
            {order.payment === "pending" && !payments.length && (
              <p className="text-muted-foreground mt-3 text-sm">
                You can record the cash once the order is shipped.
              </p>
            )}
          </section>

          <section className={cardClass} aria-labelledby="order-items">
            <h2 id="order-items" className="font-semibold">
              Items
            </h2>
            <ul className="mt-3 divide-y text-sm">
              {order.lines.map((line) => (
                <li key={line.id} className="flex justify-between gap-4 py-3">
                  <span>
                    {line.quantity} × {line.name}
                    <span className="text-muted-foreground block text-xs">
                      {formatPrice(line.unitPaisa)} each
                    </span>
                  </span>
                  <span className="whitespace-nowrap">
                    {formatPrice(line.unitPaisa * line.quantity)}
                  </span>
                </li>
              ))}
            </ul>
            <dl className="space-y-2 border-t pt-3 text-sm">
              {[
                ["Subtotal", formatPrice(order.subtotal)],
                [
                  "Delivery",
                  order.delivery ? formatPrice(order.delivery) : "Free",
                ],
                ["Total", formatPrice(order.total)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex justify-between gap-4 last:font-semibold"
                >
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-muted-foreground mt-4 text-xs leading-5">
              {order.stock
                ? stockText[order.stock]
                : "Placed before stock tracking, so it doesn't affect stock."}
            </p>
          </section>
        </div>

        <div className="space-y-5">
          <section className={cardClass} aria-labelledby="order-customer">
            <h2 id="order-customer" className="font-semibold">
              Customer
            </h2>
            <dl className="mt-3 space-y-3 text-sm">
              {[
                ["Name", order.customer.name],
                ["Phone", order.customer.phone],
                ["Email", order.customer.email],
                ["City", order.customer.city],
                ["Address", order.customer.address],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground text-xs">{label}</dt>
                  <dd className="break-words">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button asChild variant="outline">
                <a href={"tel:+" + phone}>Call</a>
              </Button>
              <Button asChild variant="outline">
                <a
                  href={`https://wa.me/${phone}?text=${encodeURIComponent(`About your order ${order.reference}: `)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  WhatsApp
                </a>
              </Button>
            </div>
          </section>

          <section className={cardClass} aria-labelledby="order-history">
            <h2 id="order-history" className="font-semibold">
              History
            </h2>
            <ol className="mt-3 space-y-4 text-sm">
              <li>
                Order placed
                <span className="text-muted-foreground block text-xs">
                  {formatDate(order.createdAt)}
                </span>
              </li>
              {alert && (
                <li className={alert.problem ? "text-warning" : ""}>
                  {alert.text}
                  {order.alertAt && (
                    <span className="text-muted-foreground block text-xs">
                      {formatDate(order.alertAt)}
                    </span>
                  )}
                </li>
              )}
              {order.history.map((entry, index) => (
                <li key={index}>
                  {entry.text}
                  {entry.note && (
                    <span className="block break-words">{entry.note}</span>
                  )}
                  <span className="text-muted-foreground block text-xs break-all">
                    {formatDate(entry.at)} · {entry.by}
                  </span>
                </li>
              ))}
            </ol>
          </section>
          <Button asChild variant="ghost" className="px-3">
            <Link href="/admin/orders">Back to orders</Link>
          </Button>
        </div>
      </div>

      {change?.kind === "status" && (
        <ConfirmDialog
          title={statusActions[change.to] + "?"}
          confirmLabel={statusActions[change.to]}
          destructive={change.to === "cancelled" || change.to === "returned"}
          onClose={() => setChange(null)}
          onConfirm={(form) =>
            save(
              form.has("restock")
                ? { restock: form.get("restock") === "yes" }
                : {},
            )
          }
        >
          <p>
            {order.reference} will move from {statusLabels[order.status]} to{" "}
            {statusLabels[change.to]}. This can&apos;t be undone.
          </p>
          {change.to === "shipped" && unpaidTransfer && (
            <p className="text-warning font-semibold">
              The Easypaisa payment for this order isn&apos;t approved.
            </p>
          )}
          {change.to === "cancelled" && order.stock === "reserved" && (
            <p>Its units will go back into stock.</p>
          )}
          {change.to === "returned" && order.stock === "reserved" && (
            <fieldset>
              <legend className="font-semibold">
                Can the returned units be sold again?
              </legend>
              <label className="flex min-h-11 items-center gap-3">
                <input type="radio" name="restock" value="yes" required />
                Yes, put them back into stock
              </label>
              <label className="flex min-h-11 items-center gap-3">
                <input type="radio" name="restock" value="no" required />
                No, leave stock unchanged
              </label>
            </fieldset>
          )}
        </ConfirmDialog>
      )}
      {change?.kind === "payment" && (
        <ConfirmDialog
          title={paymentActions[change.to] + "?"}
          confirmLabel={
            change.to === "pending" ? "Undo" : paymentActions[change.to]
          }
          destructive={change.to === "rejected"}
          onClose={() => setChange(null)}
          onConfirm={(form) => {
            const reason = String(form.get("reason") ?? "").trim();
            return save(reason ? { reason } : {});
          }}
        >
          <p>
            {change.to === "approved"
              ? `Approve only if ${formatPrice(order.total)} has arrived in your Easypaisa account.`
              : change.to === "rejected"
                ? "The order stays open. The customer isn't told automatically, so contact them about the payment."
                : change.to === "collected"
                  ? `Record that you received ${formatPrice(order.total)} for this order.`
                  : "The payment will show as pending again."}
          </p>
          {change.to === "rejected" && (
            <label className="block font-medium">
              Reason (optional)
              <textarea
                className={fieldClass}
                name="reason"
                rows={3}
                maxLength={200}
              />
            </label>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
