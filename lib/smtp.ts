import "server-only";

import nodemailer from "nodemailer";
import { site } from "@/content/site";
import { products } from "@/content/products";
import type { SmtpEnv } from "./env-schema";
import type { OrderAlert } from "./order-alert-schema";
import { formatPrice } from "./utils";

export function createMailTransport(env: SmtpEnv) {
  const secure = env.SMTP_PORT === 465 || env.SMTP_PORT === 2465;
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure,
    requireTLS: !secure,
    tls: { minVersion: "TLSv1.2" },
    auth: {
      user: env.SMTP_USER,
      pass:
        env.SMTP_HOST.toLowerCase() === "smtp.gmail.com"
          ? env.SMTP_PASS.replace(/\s/g, "")
          : env.SMTP_PASS,
    },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 15_000,
  });
}

async function deliver(
  env: SmtpEnv,
  message: { to: string; subject: string; paragraphs: string[] },
  failure: string,
): Promise<void> {
  const transporter = createMailTransport(env);
  try {
    const result = await transporter.sendMail({
      from: { name: site.name, address: env.EMAIL_FROM },
      to: { name: "", address: message.to },
      replyTo: env.STORE_CONTACT_EMAIL,
      subject: message.subject,
      text: message.paragraphs.join("\n\n"),
    });
    if (!result.accepted.length) throw new Error("No recipient accepted.");
  } catch (error) {
    // Provider errors can contain addresses, credentials or raw SMTP responses.
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;
    const knownCodes = [
      "EAUTH",
      "ETIMEDOUT",
      "ECONNECTION",
      "ESOCKET",
      "EDNS",
      "EENVELOPE",
      "EMESSAGE",
      "ETLS",
    ];
    console.error("[email] smtp_delivery_failed", {
      code:
        typeof code === "string" && knownCodes.includes(code)
          ? code
          : "UNKNOWN",
    });
    throw new Error(failure);
  } finally {
    transporter.close();
  }
}

/** A fixed verification template; callers cannot choose the sender or email body. */
export function sendVerificationCodeViaSmtp(
  env: SmtpEnv,
  email: string,
  code: string,
): Promise<void> {
  return deliver(
    env,
    {
      to: email,
      subject: `Verify your email for ${site.name}`,
      paragraphs: [
        `Your ${site.name} verification code is ${code}.`,
        "Enter this code on the verification page to finish creating your account.",
        "The code expires shortly and can only be used once.",
        "If you didn't request an account, you can ignore this message.",
      ],
    },
    "Could not send the verification email.",
  );
}

/** A fixed new-order template, sent only to the store's own address. */
export function sendOrderAlertViaSmtp(
  env: SmtpEnv,
  appUrl: string,
  alert: OrderAlert,
): Promise<void> {
  return deliver(
    env,
    {
      to: env.STORE_CONTACT_EMAIL,
      subject: `New order ${alert.reference}`,
      paragraphs: [
        `New order ${alert.reference} for ${formatPrice(alert.total)}.`,
        alert.items
          .map(
            ({ id, quantity }) =>
              `${quantity} × ${products.find((item) => item.id === id)?.shortName ?? "Item"}`,
          )
          .join("\n"),
        alert.method === "cod"
          ? "Payment: Cash on delivery"
          : "Payment: Easypaisa transfer, awaiting your review",
        `Customer details and actions: ${new URL("/admin/orders/" + alert.id, appUrl).href}`,
      ],
    },
    "Could not send the order alert.",
  );
}
