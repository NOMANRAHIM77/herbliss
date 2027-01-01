"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AdminOrderRow } from "@/lib/admin-types";
import {
  paymentLabels,
  statusLabels,
  type OrderStatus,
  type PaymentState,
} from "@/lib/order-status";
import { cn } from "@/lib/utils";

export const fieldClass =
  "border-input focus:outline-success mt-2 min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm";
export const cardClass = "rounded-2xl border bg-white p-4 sm:p-6";

const good = "bg-success-background text-success border-success/25";
const waiting = "bg-warning-background text-warning border-warning/25";
const bad = "border-destructive/25 text-destructive bg-red-50";
const neutral = "bg-muted text-foreground";
const tones: Record<OrderStatus | PaymentState, string> = {
  new: waiting,
  confirmed: neutral,
  packed: neutral,
  shipped: neutral,
  delivered: good,
  cancelled: bad,
  returned: bad,
  pending: neutral,
  collected: good,
  review: waiting,
  approved: good,
  rejected: bad,
};

export function StateBadge({ state }: { state: OrderStatus | PaymentState }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
        tones[state],
      )}
    >
      {{ ...statusLabels, ...paymentLabels }[state]}
    </span>
  );
}

export const alertLabels: Record<
  NonNullable<AdminOrderRow["alert"]>,
  { text: string; problem: boolean }
> = {
  pending: { text: "Alert email not sent yet", problem: false },
  sending: { text: "Alert email being sent, not confirmed", problem: false },
  sent: { text: "Alert email sent", problem: false },
  failed: { text: "Alert email failed", problem: true },
  disabled: { text: "Alert email is turned off", problem: true },
};

export function LoadState({
  error,
  retry,
  label,
}: {
  error: string;
  retry: () => void;
  label: string;
}) {
  if (!error)
    return (
      <p role="status" className="text-muted-foreground py-8 text-sm">
        Loading {label}…
      </p>
    );
  return (
    <div role="alert" className={cardClass}>
      <p className="text-sm">{error}</p>
      <Button variant="outline" className="mt-4" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

/** A native modal dialog, so focus and Escape behave as expected. */
export function ConfirmDialog({
  title,
  confirmLabel,
  destructive,
  children,
  onConfirm,
  onClose,
}: {
  title: string;
  confirmLabel: string;
  destructive?: boolean;
  children: React.ReactNode;
  /** Resolves when done; a rejection keeps the dialog open with its message. */
  onConfirm: (form: FormData) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={onClose}
      className="text-foreground m-auto w-[calc(100vw-2rem)] max-w-md rounded-2xl border bg-white p-6 backdrop:bg-black/45"
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const form = new FormData(event.currentTarget);
          setBusy(true);
          setError("");
          try {
            await onConfirm(form);
            dialog.current?.close();
          } catch (failure) {
            setError(
              failure instanceof Error ? failure.message : "Please try again.",
            );
            setBusy(false);
          }
        }}
      >
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <div className="mt-3 space-y-4 text-sm leading-6">{children}</div>
        {error && (
          <p role="alert" className="text-destructive mt-4 text-sm">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Go back
          </Button>
          <Button
            type="submit"
            disabled={busy}
            className={cn(
              destructive &&
                "bg-destructive hover:bg-destructive/90 active:bg-destructive/90 text-white",
            )}
          >
            {busy ? "Saving…" : confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
