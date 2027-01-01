import "server-only";

import { getEnv } from "./env";
import { parseSmtpEnv } from "./env-schema";
import type { OrderAlert } from "./order-alert-schema";
import {
  createMailTransport,
  sendOrderAlertViaSmtp,
  sendVerificationCodeViaSmtp,
} from "./smtp";

export class MailConfigurationError extends Error {
  constructor() {
    super(
      "Email delivery is disabled or incomplete. Check the email settings.",
    );
    this.name = "MailConfigurationError";
  }
}

/** Render cannot reach SMTP, so the storefront's protected endpoint sends for it. */
async function sendThroughRelay(
  path: string,
  payload: object,
  failure: string,
): Promise<void> {
  const env = getEnv();
  if (!env.EMAIL_RELAY_SECRET) throw new MailConfigurationError();
  try {
    const response = await fetch(new URL(path, env.NEXT_PUBLIC_APP_URL), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.EMAIL_RELAY_SECRET}`,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(40_000),
    });
    if (!response.ok) {
      console.error("[email] relay_http_error", { status: response.status });
      throw new Error("Email relay failed.");
    }
    if ((await response.json()).sent !== true) {
      throw new Error("Email relay returned an unexpected response.");
    }
  } catch {
    // Never surface the relay secret, recipient, code or upstream response.
    console.error("[email] relay_delivery_failed");
    throw new Error(failure);
  }
}

function warnDirectSmtpOnRender() {
  if (process.env.RENDER === "true") {
    console.warn(
      "[email] direct_smtp_on_render: Render Free requires EMAIL_DELIVERY=relay",
    );
  }
}

export async function sendVerificationCode(
  email: string,
  code: string,
): Promise<void> {
  const env = getEnv();
  if (!env.ENABLE_EMAIL) throw new MailConfigurationError();
  if (env.EMAIL_DELIVERY === "relay") {
    return sendThroughRelay(
      "/internal/email-verification",
      { email, code },
      "Could not send the verification email.",
    );
  }
  warnDirectSmtpOnRender();
  await sendVerificationCodeViaSmtp(parseSmtpEnv(process.env), email, code);
}

export async function sendStoreOrderAlert(alert: OrderAlert): Promise<void> {
  const env = getEnv();
  if (!env.ENABLE_EMAIL) throw new MailConfigurationError();
  if (env.EMAIL_DELIVERY === "relay") {
    return sendThroughRelay(
      "/internal/order-alert",
      alert,
      "Could not send the order alert.",
    );
  }
  warnDirectSmtpOnRender();
  await sendOrderAlertViaSmtp(
    parseSmtpEnv(process.env),
    env.NEXT_PUBLIC_APP_URL,
    alert,
  );
}

/** Test SMTP connectivity and authentication without delivering a message. */
export async function verifySmtpConnection(): Promise<void> {
  const env = getEnv();
  if (!env.ENABLE_EMAIL || env.EMAIL_DELIVERY === "relay") {
    throw new MailConfigurationError();
  }
  const transporter = createMailTransport(parseSmtpEnv(process.env));
  try {
    await transporter.verify();
  } finally {
    transporter.close();
  }
}
