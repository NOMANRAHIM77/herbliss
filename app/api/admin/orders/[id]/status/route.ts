import { z } from "zod";
import { adminJson, readAdminBody, withAdmin } from "@/lib/admin-api";
import { changeStatus } from "@/lib/admin-orders";
import { orderStatuses } from "@/lib/order-status";

export const runtime = "nodejs";
const change = z.strictObject({
  to: z.enum(orderStatuses),
  version: z.number().int().min(0),
  restock: z.boolean().optional(),
});

export function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withAdmin(request, async ({ email }) => {
    const input = await readAdminBody(request, change);
    return adminJson(await changeStatus((await params).id, input, email));
  });
}
