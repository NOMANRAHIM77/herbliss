import "server-only";
import type { z } from "zod";
import { currentAdmin } from "@/lib/admin-auth";
import { isAllowedAuthOrigin } from "@/lib/auth-origin";
import { getEnv } from "@/lib/env";

export const adminHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

export function adminJson(body: object, status = 200) {
  return Response.json(body, { status, headers: adminHeaders });
}

/** An expected failure whose message is safe to show to the vendor. */
export class AdminError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function readAdminBody<Body>(
  request: Request,
  schema: z.ZodType<Body>,
): Promise<Body> {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new AdminError("JSON required.", 415);
  const raw = await request.text();
  if (raw.length > 4096) throw new AdminError("Request is too large.", 413);
  try {
    return schema.parse(JSON.parse(raw));
  } catch {
    throw new AdminError("Check the details and try again.", 400);
  }
}

/** Shared error handling, plus an origin check on everything except reads. */
export async function adminResponse(
  request: Request,
  work: () => Promise<Response>,
) {
  try {
    if (
      request.method !== "GET" &&
      !isAllowedAuthOrigin(
        request,
        getEnv().NEXT_PUBLIC_APP_URL,
        process.env.NODE_ENV === "development",
      )
    )
      throw new AdminError("Request not allowed.", 403);
    return await work();
  } catch (error) {
    if (error instanceof AdminError)
      return adminJson({ error: error.message }, error.status);
    console.error("[admin] request_failed");
    return adminJson(
      { error: "The store service is unavailable. Please try again." },
      503,
    );
  }
}

/** Every admin data route goes through here, so none can skip the session. */
export function withAdmin(
  request: Request,
  work: (admin: { email: string }) => Promise<Response>,
) {
  return adminResponse(request, async () => {
    const admin = await currentAdmin();
    if (!admin) throw new AdminError("Log in to continue.", 401);
    return work(admin);
  });
}
