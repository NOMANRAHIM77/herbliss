import { adminJson, withAdmin } from "@/lib/admin-api";

export const runtime = "nodejs";

export function GET(request: Request) {
  return withAdmin(request, async ({ email }) => adminJson({ email }));
}
