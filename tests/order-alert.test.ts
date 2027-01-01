import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendMail: vi.fn(),
  createTransport: vi.fn(),
  order: {} as Record<string, unknown> & { alert: { state: string } },
  env: {} as Record<string, unknown>,
}));
vi.mock("server-only", () => ({}));
vi.mock("nodemailer", () => ({
  default: { createTransport: mocks.createTransport },
}));
vi.mock("@/lib/env", () => ({ getEnv: () => mocks.env }));
vi.mock("@/lib/orders", () => ({
  orderRecords: async () => ({
    findOneAndUpdate: async (
      _filter: object,
      update: { $set: { alert: { state: string } } },
    ) => {
      if (mocks.order.alert.state !== "pending") return null;
      mocks.order.alert = update.$set.alert;
      return mocks.order;
    },
    updateOne: async (
      _filter: object,
      update: { $set: { alert: { state: string } } },
    ) => {
      mocks.order.alert = update.$set.alert;
    },
  }),
}));

import { POST } from "@/app/internal/order-alert/route";
import { sendOrderAlert } from "@/lib/order-alert";

const secret = "relay-test-secret-with-at-least-thirty-two-characters";
const id = "a".repeat(64);
const payload = {
  id,
  reference: "HL-AAAAAAAAAAAA",
  method: "cod",
  total: 200000,
  items: [{ id: "preview-duo", quantity: 1 }],
};
const post = (body: object, token = secret) =>
  POST(
    new Request("https://shop.example.test/internal/order-alert", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.env = {
    ENABLE_EMAIL: true,
    EMAIL_DELIVERY: "relay",
    EMAIL_RELAY_SECRET: secret,
    NEXT_PUBLIC_APP_URL: "https://shop.example.test",
  };
  mocks.order = {
    _id: id,
    reference: payload.reference,
    method: "cod",
    total: 200000,
    lines: [{ id: "preview-duo", name: "Duo", quantity: 1, unitPaisa: 200000 }],
    customer: { name: "Private Person", phone: "03001234567" },
    alert: { state: "pending" },
  };
  for (const [key, value] of Object.entries({
    BACKEND_URL: "https://api.example.test",
    NEXT_PUBLIC_APP_URL: "https://shop.example.test",
    EMAIL_RELAY_SECRET: secret,
    RENDER: "",
    VERCEL: "",
    SMTP_HOST: "smtp.example.test",
    SMTP_PORT: "465",
    SMTP_USER: "sender@example.test",
    SMTP_PASS: "test-password",
    EMAIL_FROM: "sender@example.test",
    STORE_CONTACT_EMAIL: "store@example.test",
  }))
    vi.stubEnv(key, value);
  mocks.createTransport.mockReturnValue({
    sendMail: mocks.sendMail,
    close: vi.fn(),
  });
  mocks.sendMail.mockResolvedValue({ accepted: ["store@example.test"] });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("new-order alert", () => {
  it("reaches only the store, once, without customer details", async () => {
    const relay = vi.fn((url: URL, options: RequestInit) =>
      POST(new Request(url, options)),
    );
    vi.stubGlobal("fetch", relay);
    await sendOrderAlert(id);
    await sendOrderAlert(id);
    expect(relay).toHaveBeenCalledTimes(1);
    expect(mocks.order.alert.state).toBe("sent");
    const message = mocks.sendMail.mock.calls[0][0];
    expect(message.to.address).toBe("store@example.test");
    expect(message.text).toContain("1 × Oil & Shampoo Duo");
    expect(message.text).toContain(
      "https://shop.example.test/admin/orders/" + id,
    );
    const sent = JSON.stringify([message, relay.mock.calls[0][1].body]);
    expect(sent).not.toMatch(/Private Person|03001234567/);
  });

  it("records failures and disabled email without throwing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(sendOrderAlert(id)).resolves.toBeUndefined();
    expect(mocks.order.alert.state).toBe("failed");
    mocks.order.alert = { state: "pending" };
    mocks.env.ENABLE_EMAIL = false;
    await sendOrderAlert(id);
    expect(mocks.order.alert.state).toBe("disabled");
  });

  it("rejects unauthorized, altered and oversized requests", async () => {
    expect((await post(payload, "wrong")).status).toBe(401);
    for (const body of [
      { ...payload, to: "someone@example.test" },
      { ...payload, subject: "Custom" },
      { ...payload, id: "../../login" },
      { ...payload, items: [] },
    ])
      expect((await post(body)).status).toBe(400);
    expect((await post({ ...payload, pad: "x".repeat(3000) })).status).toBe(
      413,
    );
    vi.stubEnv("BACKEND_URL", "");
    expect((await post(payload)).status).toBe(404);
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });
});
