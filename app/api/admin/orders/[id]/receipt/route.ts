import { AdminError, adminHeaders, withAdmin } from "@/lib/admin-api";
import { orderRecords } from "@/lib/orders";

export const runtime = "nodejs";

/** The payment screenshot, without the customer link's seven-day limit. */
export function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withAdmin(request, async () => {
    const { id } = await params;
    const order = /^[a-f0-9]{64}$/.test(id)
      ? await (
          await orderRecords()
        ).findOne({ _id: id }, { projection: { receipt: 1 } })
      : null;
    if (!order?.receipt) throw new AdminError("Screenshot not found.", 404);
    return new Response(Uint8Array.from(order.receipt.bytes.value()), {
      headers: {
        ...adminHeaders,
        "Content-Type": order.receipt.mimeType,
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
