import { adminJson, withAdmin } from "@/lib/admin-api";
import { getOrder } from "@/lib/admin-orders";

export const runtime = "nodejs";

export function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withAdmin(request, async () =>
    adminJson(await getOrder((await params).id)),
  );
}
