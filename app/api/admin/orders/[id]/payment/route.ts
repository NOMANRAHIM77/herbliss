import { z } from "zod";
import { adminJson, readAdminBody, withAdmin } from "@/lib/admin-api";
import { changePayment } from "@/lib/admin-orders";
import { paymentStates } from "@/lib/order-status";

export const runtime = "nodejs";
const change = z.strictObject({
  to: z.enum(paymentStates),
  version: z.number().int().min(0),
  reason: z.string().trim().max(200).optional(),
});

export function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withAdmin(request, async ({ email }) => {
    const input = await readAdminBody(request, change);
    return adminJson(await changePayment((await params).id, input, email));
  });
}
