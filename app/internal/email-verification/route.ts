import { z } from "zod";
import { parseSmtpEnv } from "@/lib/env-schema";
import { handleRelayRequest } from "@/lib/relay-request";
import { sendVerificationCodeViaSmtp } from "@/lib/smtp";

export const runtime = "nodejs";
export const maxDuration = 60;

const payloadSchema = z.strictObject({
  email: z.email().max(254),
  code: z.string().regex(/^\d{6}$/),
});

export function POST(request: Request) {
  return handleRelayRequest(
    request,
    payloadSchema,
    ({ email, code }) =>
      sendVerificationCodeViaSmtp(parseSmtpEnv(process.env), email, code),
    "Could not send the verification email.",
  );
}
