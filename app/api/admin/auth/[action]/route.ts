import { z } from "zod";
import {
  AdminError,
  adminHeaders,
  adminJson,
  adminResponse,
  readAdminBody,
} from "@/lib/admin-api";
import { loginAdmin, logoutAdmin } from "@/lib/admin-auth";

export const runtime = "nodejs";
const credentials = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(1).max(128),
});

export function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  return adminResponse(request, async () => {
    const { action } = await params;
    if (action === "logout") {
      await logoutAdmin();
      return adminJson({ ok: true });
    }
    if (action !== "login") throw new AdminError("Not found.", 404);
    const { email, password } = await readAdminBody(request, credentials);
    const client =
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    const result = await loginAdmin(email, password, client);
    if (result === "limited")
      return Response.json(
        { error: "Too many attempts. Please try again in 15 minutes." },
        { status: 429, headers: { ...adminHeaders, "Retry-After": "900" } },
      );
    if (result === "invalid")
      throw new AdminError("Email or password is incorrect.", 401);
    return adminJson({ ok: true });
  });
}
