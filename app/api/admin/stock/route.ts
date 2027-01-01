import { z } from "zod";
import {
  AdminError,
  adminJson,
  readAdminBody,
  withAdmin,
} from "@/lib/admin-api";
import type { AdminStock } from "@/lib/admin-types";
import { readStock, setStock, stockedProducts } from "@/lib/inventory";

export const runtime = "nodejs";
const units = z.number().int().min(0).max(100_000);
const change = z.strictObject({
  productId: z.enum(stockedProducts.map((item) => item.id)),
  expected: units,
  quantity: units,
});

async function stock(): Promise<AdminStock> {
  const levels = await readStock();
  return {
    products: stockedProducts.map(({ id, shortName, size }) => ({
      id,
      name: shortName,
      size,
      quantity: levels[id] ?? 0,
    })),
  };
}

export function GET(request: Request) {
  return withAdmin(request, async () => adminJson(await stock()));
}

export function POST(request: Request) {
  return withAdmin(request, async ({ email }) => {
    const input = await readAdminBody(request, change);
    if (
      !(await setStock(input.productId, input.expected, input.quantity, email))
    )
      throw new AdminError(
        "Stock changed while you were editing, probably because of an order. Check the new number and try again.",
        409,
      );
    return adminJson(await stock());
  });
}
