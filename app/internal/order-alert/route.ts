import { parseSmtpEnv, parseStorefrontEnv } from "@/lib/env-schema";
import { orderAlertSchema } from "@/lib/order-alert-schema";
import { handleRelayRequest } from "@/lib/relay-request";
import { sendOrderAlertViaSmtp } from "@/lib/smtp";

export const runtime = "nodejs";
export const maxDuration = 60;

/** The recipient is always STORE_CONTACT_EMAIL; callers cannot choose it. */
export function POST(request: Request) {
  return handleRelayRequest(
    request,
    orderAlertSchema,
    async (alert) =>
      sendOrderAlertViaSmtp(
        parseSmtpEnv(process.env),
        parseStorefrontEnv(process.env).NEXT_PUBLIC_APP_URL,
        alert,
      ),
    "Could not send the order alert.",
  );
}
