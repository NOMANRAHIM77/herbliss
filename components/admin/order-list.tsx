"use client";
import Link from "next/link";
import { MailWarning } from "lucide-react";
import {
  alertLabels,
  cardClass,
  fieldClass,
  LoadState,
  StateBadge,
} from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { formatDate, useAdminData } from "@/lib/admin-client";
import type { AdminOrderList } from "@/lib/admin-types";
import {
  orderStatuses,
  paymentLabels,
  paymentStates,
  statusLabels,
} from "@/lib/order-status";
import { formatPrice } from "@/lib/utils";

export type OrderFilters = {
  q: string;
  status: string;
  payment: string;
  page: string;
};

function search(filters: OrderFilters) {
  const params = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value),
  );
  return params.size ? "?" + params : "";
}

export function OrderList({ filters }: { filters: OrderFilters }) {
  const { data, error, reload } = useAdminData<AdminOrderList>(
    "/orders" + search(filters),
  );
  const filtered = Boolean(filters.q || filters.status || filters.payment);
  return (
    <>
      <form
        action="/admin/orders"
        role="search"
        className="mb-6 grid items-end gap-3 sm:grid-cols-[1fr_11rem_11rem_auto]"
      >
        <label className="text-sm font-medium">
          Search
          <input
            className={fieldClass}
            type="search"
            name="q"
            defaultValue={filters.q}
            maxLength={80}
            placeholder="Reference, name or phone"
          />
        </label>
        <label className="text-sm font-medium">
          Status
          <select
            className={fieldClass}
            name="status"
            defaultValue={filters.status}
          >
            <option value="">All</option>
            {orderStatuses.map((value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Payment
          <select
            className={fieldClass}
            name="payment"
            defaultValue={filters.payment}
          >
            <option value="">All</option>
            {paymentStates.map((value) => (
              <option key={value} value={value}>
                {paymentLabels[value]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">Apply</Button>
      </form>

      {!data || error ? (
        <LoadState error={error} retry={reload} label="orders" />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-muted-foreground text-sm">
              {data.total} {data.total === 1 ? "order" : "orders"}
              {filtered && " found"}
            </p>
            <div className="flex">
              {filtered && (
                <Button asChild variant="ghost" className="px-3">
                  <Link href="/admin/orders">Clear filters</Link>
                </Button>
              )}
              <Button variant="ghost" className="px-3" onClick={reload}>
                Refresh
              </Button>
            </div>
          </div>
          {!data.orders.length ? (
            <div className={cardClass + " py-12 text-center"}>
              <p className="font-semibold">
                {filtered ? "No orders match" : "No orders yet"}
              </p>
              <p className="text-muted-foreground mt-2 text-sm">
                {filtered
                  ? "Try a different search or clear the filters."
                  : "New orders appear here as soon as customers submit them."}
              </p>
            </div>
          ) : (
            <ul className="divide-y rounded-2xl border bg-white">
              {data.orders.map((order) => (
                <li key={order.id}>
                  <Link
                    href={"/admin/orders/" + order.id}
                    className="hover:bg-accent grid gap-x-6 gap-y-2 p-4 sm:grid-cols-3 sm:items-center"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">
                        {order.reference}
                      </span>
                      <span className="text-muted-foreground block text-xs leading-5">
                        {formatDate(order.createdAt)}
                      </span>
                    </span>
                    <span className="min-w-0 text-sm">
                      <span className="block truncate">
                        {order.name}, {order.city}
                      </span>
                      <span className="block font-semibold">
                        {formatPrice(order.total)}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2 sm:justify-end">
                      {order.alert && alertLabels[order.alert].problem && (
                        <span
                          className="text-warning"
                          title={alertLabels[order.alert].text}
                        >
                          <MailWarning size={18} aria-hidden="true" />
                          <span className="sr-only">
                            {alertLabels[order.alert].text}
                          </span>
                        </span>
                      )}
                      <StateBadge state={order.payment} />
                      <StateBadge state={order.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {(data.pages > 1 || data.page > 1) && (
            <nav
              aria-label="Order pages"
              className="mt-5 flex items-center justify-between gap-3"
            >
              {[
                { label: "Newer", page: data.page - 1 },
                { label: "Older", page: data.page + 1 },
              ].map(({ label, page }, index) => (
                <div key={label} className={index ? "order-last" : ""}>
                  <Button
                    asChild={page >= 1 && page <= data.pages}
                    variant="outline"
                    disabled={page < 1 || page > data.pages}
                  >
                    {page >= 1 && page <= data.pages ? (
                      <Link
                        href={
                          "/admin/orders" +
                          search({ ...filters, page: String(page) })
                        }
                      >
                        {label}
                      </Link>
                    ) : (
                      label
                    )}
                  </Button>
                </div>
              ))}
              <p className="text-muted-foreground text-sm">
                Page {data.page} of {data.pages}
              </p>
            </nav>
          )}
        </>
      )}
    </>
  );
}
