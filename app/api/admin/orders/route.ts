import { z } from "zod";
import { AdminError, adminJson, withAdmin } from "@/lib/admin-api";
import { listOrders } from "@/lib/admin-orders";
import { orderStatuses, paymentStates } from "@/lib/order-status";

export const runtime = "nodejs";
const query = z.object({
  q: z.string().max(80).optional(),
  status: z.enum(orderStatuses).optional(),
  payment: z.enum(paymentStates).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export function GET(request: Request) {
  return withAdmin(request, async () => {
    const params = new URL(request.url).searchParams;
    const parsed = query.safeParse(
      Object.fromEntries(Array.from(params).filter(([, value]) => value)),
    );
    if (!parsed.success) throw new AdminError("Check the filters.", 400);
    return adminJson(await listOrders(parsed.data));
  });
}
