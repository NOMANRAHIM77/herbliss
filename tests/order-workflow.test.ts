import { describe, expect, it, vi } from "vitest";
import {
  currentPayment,
  currentStatus,
  nextPayments,
  nextStatuses,
  orderStatuses,
  type OrderStatus,
} from "@/lib/order-status";
import { availableUnits, cartTotals, cleanCart, stockNeeded } from "@/lib/cart";

const db = vi.hoisted(() => ({
  stock: new Map<string, number>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  inTransaction: vi.fn(),
  connectDB: async () => ({
    connection: {
      db: {
        collection: () => ({
          updateOne: async (
            filter: { _id: string; quantity?: number | { $gte: number } },
            update: {
              $inc?: { quantity: number };
              $set: { quantity?: number };
            },
          ) => {
            const now = db.stock.get(filter._id);
            const wanted = filter.quantity;
            if (
              now === undefined ||
              (typeof wanted === "number" && now !== wanted) ||
              (typeof wanted === "object" && now < wanted.$gte)
            )
              return { matchedCount: 0 };
            db.stock.set(
              filter._id,
              update.$set.quantity ?? now + (update.$inc?.quantity ?? 0),
            );
            return { matchedCount: 1 };
          },
          findOne: async ({ _id }: { _id: string }) => ({
            quantity: db.stock.get(_id),
          }),
        }),
      },
    },
  }),
}));

import { orderFilter } from "@/lib/admin-orders";
import { setStock, takeStock } from "@/lib/inventory";

const oil = "preview-hair-oil";
const shampoo = "preview-shampoo";
const duo = "preview-duo";

describe("order status rules", () => {
  it("allows only the documented steps", () => {
    const allowed: Record<OrderStatus, OrderStatus[]> = {
      new: ["confirmed", "cancelled"],
      confirmed: ["packed", "cancelled"],
      packed: ["shipped", "cancelled"],
      shipped: ["delivered", "returned"],
      delivered: ["returned"],
      cancelled: [],
      returned: [],
    };
    for (const from of orderStatuses)
      expect(nextStatuses(from)).toEqual(allowed[from]);
  });

  it("reads orders saved before the admin panel", () => {
    expect(currentStatus("awaiting-confirmation")).toBe("new");
    expect(currentStatus("awaiting-payment-review")).toBe("new");
    expect(currentPayment("cod")).toBe("pending");
    expect(currentPayment("easypaisa-manual")).toBe("review");
    expect(orderFilter({ status: "new" })).toEqual({
      $and: [
        {
          status: {
            $in: ["new", "awaiting-confirmation", "awaiting-payment-review"],
          },
        },
      ],
    });
  });

  it("keeps payment separate and records cash only after shipping", () => {
    expect(nextPayments("pending", "packed")).toEqual([]);
    expect(nextPayments("pending", "shipped")).toEqual(["collected"]);
    expect(nextPayments("pending", "delivered")).toEqual(["collected"]);
    expect(nextPayments("review", "new")).toEqual(["approved", "rejected"]);
    expect(nextPayments("rejected", "new")).toEqual(["approved"]);
  });
});

describe("admin search", () => {
  it("escapes regular expressions and ignores the phone prefix", () => {
    expect(JSON.stringify(orderFilter({ q: ".*(" }))).toContain(
      JSON.stringify("\\.\\*\\("),
    );
    for (const q of ["0300 1234567", "+923001234567", "00923001234567"])
      expect(JSON.stringify(orderFilter({ q }))).toContain(
        '"customer.phone":{"$regex":"3001234567"}',
      );
    expect(orderFilter({ q: "  " })).toEqual({});
  });
});

describe("stock", () => {
  it("counts the duo as oil plus shampoo", () => {
    expect(
      stockNeeded([
        { id: duo, quantity: 2 },
        { id: oil, quantity: 1 },
      ]),
    ).toEqual([
      { productId: oil, quantity: 3 },
      { productId: shampoo, quantity: 2 },
    ]);
  });

  it("limits the cart to live stock shared with the duo", () => {
    const stock = { [oil]: 3, [shampoo]: 5 };
    const cart = [{ id: oil, quantity: 2 }];
    expect(availableUnits(duo, cart, stock)).toBe(1);
    expect(availableUnits(oil, cart, stock)).toBe(3);
    expect(availableUnits(duo, [], { [oil]: 0, [shampoo]: 5 })).toBe(0);
    expect(cleanCart([...cart, { id: duo, quantity: 4 }], stock)).toEqual([
      { id: oil, quantity: 2 },
      { id: duo, quantity: 1 },
    ]);
  });

  it("does not block the cart when stock is unknown", () => {
    expect(cleanCart([{ id: oil, quantity: 40 }], null)).toEqual([
      { id: oil, quantity: 40 },
    ]);
    expect(cartTotals([{ id: oil, quantity: 40 }]).subtotal).toBe(74900 * 40);
  });

  it("refuses to sell more than remains", async () => {
    db.stock = new Map([[oil, 1]]);
    const session = {} as Parameters<typeof takeStock>[1];
    const parts = [{ productId: oil, quantity: 1 }];
    await takeStock(parts, session);
    expect(db.stock.get(oil)).toBe(0);
    await expect(takeStock(parts, session)).rejects.toMatchObject({
      productId: oil,
      available: 0,
    });
    expect(db.stock.get(oil)).toBe(0);
  });

  it("rejects a stock edit based on an outdated number", async () => {
    db.stock = new Map([[oil, 9]]);
    expect(await setStock(oil, 10, 50, "admin@example.test")).toBe(false);
    expect(db.stock.get(oil)).toBe(9);
    expect(await setStock(oil, 9, 50, "admin@example.test")).toBe(true);
    expect(db.stock.get(oil)).toBe(50);
  });
});
