"use client";
import { useState } from "react";
import { cardClass, fieldClass, LoadState } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import {
  adminRequest,
  AdminRequestError,
  useAdminData,
} from "@/lib/admin-client";
import type { AdminStock } from "@/lib/admin-types";

export function StockManager() {
  const { data, setData, error, reload } = useAdminData<AdminStock>("/stock");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<{
    id: string;
    text: string;
    failed: boolean;
  } | null>(null);
  if (!data || error)
    return <LoadState error={error} retry={reload} label="stock" />;
  return (
    <>
      <p className="text-muted-foreground mb-5 max-w-2xl text-sm leading-6">
        These are the units customers can still buy. Orders reduce them
        automatically, so don&apos;t count units already set aside for an order.
        The oil and shampoo duo uses one of each.
      </p>
      <ul className="grid gap-4 md:grid-cols-3">
        {data.products.map((product) => (
          <li key={product.id} className={cardClass}>
            <h2 className="font-semibold">{product.name}</h2>
            <p className="text-muted-foreground text-xs">{product.size}</p>
            <p className="mt-4 text-3xl font-semibold tabular-nums">
              {product.quantity}
              <span className="text-muted-foreground ml-2 text-sm font-normal">
                {product.quantity ? "available" : "sold out"}
              </span>
            </p>
            <form
              // Start from the latest number whenever it changes.
              key={product.quantity}
              className="mt-4"
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
                const quantity = Number(
                  new FormData(event.currentTarget).get("quantity"),
                );
                setBusy(product.id);
                setResult(null);
                try {
                  setData(
                    await adminRequest<AdminStock>("/stock", {
                      productId: product.id,
                      expected: product.quantity,
                      quantity,
                    }),
                  );
                  setResult({
                    id: product.id,
                    text: "Stock updated.",
                    failed: false,
                  });
                } catch (failure) {
                  setResult({
                    id: product.id,
                    text:
                      failure instanceof Error
                        ? failure.message
                        : "Please try again.",
                    failed: true,
                  });
                  if (
                    failure instanceof AdminRequestError &&
                    failure.status === 409
                  )
                    reload();
                } finally {
                  setBusy("");
                }
              }}
            >
              <label className="block text-sm font-medium">
                New quantity
                <input
                  className={fieldClass}
                  name="quantity"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100000}
                  step={1}
                  required
                  defaultValue={product.quantity}
                />
              </label>
              <Button
                type="submit"
                variant="outline"
                className="mt-3 w-full"
                disabled={Boolean(busy)}
                aria-label={`Update ${product.name} stock`}
              >
                {busy === product.id ? "Saving…" : "Update stock"}
              </Button>
            </form>
            {result?.id === product.id && (
              <p
                role={result.failed ? "alert" : "status"}
                className={
                  "mt-3 text-sm " +
                  (result.failed ? "text-destructive" : "text-success")
                }
              >
                {result.text}
              </p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
