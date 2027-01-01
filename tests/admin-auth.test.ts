import { beforeEach, describe, expect, it, vi } from "vitest";

type Doc = Record<string, unknown> & { _id: string };
const state = vi.hoisted(() => ({
  tables: new Map<string, Map<string, unknown>>(),
  cookies: new Map<string, { value: string; options?: object }>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => state.cookies.get(name),
    set: (name: string, value: string, options: object) =>
      state.cookies.set(name, { value, options }),
  }),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ NEXT_PUBLIC_APP_URL: "https://shop.example.test" }),
}));
vi.mock("@/lib/db", () => {
  function collection(name: string) {
    if (!state.tables.has(name)) state.tables.set(name, new Map());
    const rows = state.tables.get(name) as Map<string, Doc>;
    return {
      createIndex: async () => {},
      findOne: async (filter: {
        _id: string;
        expiresAt?: { $gt: Date };
      }): Promise<Doc | null> => {
        const row = rows.get(filter._id);
        if (!row) return null;
        return filter.expiresAt &&
          (row.expiresAt as Date) <= filter.expiresAt.$gt
          ? null
          : row;
      },
      insertOne: async (row: Doc) => void rows.set(row._id, row),
      deleteOne: async ({ _id }: Doc) => void rows.delete(_id),
      deleteMany: async ({ adminId }: { adminId: string }) => {
        for (const [id, row] of rows)
          if (row.adminId === adminId) rows.delete(id);
      },
      updateOne: async ({ _id }: Doc, update: { $set: object }) => {
        const old = rows.get(_id);
        rows.set(_id, { ...old, ...update.$set, _id });
        return { upsertedCount: old ? 0 : 1 };
      },
      findOneAndUpdate: async ({ _id }: Doc) => {
        const row = { _id, count: Number(rows.get(_id)?.count ?? 0) + 1 };
        rows.set(_id, row);
        return row;
      },
    };
  }
  return {
    inTransaction: vi.fn(),
    connectDB: async () => ({ connection: { db: { collection } } }),
  };
});

import { POST as auth } from "@/app/api/admin/auth/[action]/route";
import { GET as listOrders } from "@/app/api/admin/orders/route";
import { GET as getOrder } from "@/app/api/admin/orders/[id]/route";
import { POST as changeStatus } from "@/app/api/admin/orders/[id]/status/route";
import { POST as changePayment } from "@/app/api/admin/orders/[id]/payment/route";
import { GET as getReceipt } from "@/app/api/admin/orders/[id]/receipt/route";
import { GET as session } from "@/app/api/admin/session/route";
import { GET as getStock, POST as setStock } from "@/app/api/admin/stock/route";
import { adminCookie, saveAdmin } from "@/lib/admin-auth";
import { sessionCookie } from "@/lib/session-cookie";

const origin = "https://shop.example.test";
const email = "vendor@example.test";
const password = "a-long-test-password";

function request(
  method: "GET" | "POST",
  body?: object,
  headers: Record<string, string> = {},
) {
  return new Request("https://api.example.test/api/admin", {
    method,
    headers: { Origin: origin, "Content-Type": "application/json", ...headers },
    body: body && JSON.stringify(body),
  });
}
const login = (secret = password, client = "192.0.2.1", from = origin) =>
  auth(
    request(
      "POST",
      { email, password: secret },
      { Origin: from, "x-forwarded-for": client },
    ),
    { params: Promise.resolve({ action: "login" }) },
  );

beforeEach(async () => {
  state.tables.clear();
  state.cookies.clear();
  await saveAdmin(email, password);
});

describe("admin access", () => {
  it("logs in with a strict private cookie and logs out", async () => {
    const response = await login();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(state.cookies.get(adminCookie)?.options).toMatchObject({
      httpOnly: true,
      sameSite: "strict",
      path: "/api/admin",
    });
    expect((await session(request("GET"))).status).toBe(200);
    const copied = state.cookies.get(adminCookie)!;
    await auth(request("POST"), {
      params: Promise.resolve({ action: "logout" }),
    });
    state.cookies.set(adminCookie, copied);
    expect((await session(request("GET"))).status).toBe(401);
  });

  it("refuses wrong passwords and other origins", async () => {
    expect((await login("wrong-password")).status).toBe(401);
    expect(
      (await login(password, "192.0.2.1", "https://evil.test")).status,
    ).toBe(403);
    expect(state.cookies.has(adminCookie)).toBe(false);
  });

  it("limits one client without locking out the vendor elsewhere", async () => {
    for (let count = 0; count < 10; count++)
      expect((await login("wrong-password", "198.51.100.9")).status).toBe(401);
    expect((await login(password, "198.51.100.9")).status).toBe(429);
    expect((await login(password, "192.0.2.1")).status).toBe(200);
  }, 20_000);

  it("ends existing sessions when the password is replaced", async () => {
    await login();
    expect(await saveAdmin(email, "another-long-password")).toBe("updated");
    expect((await session(request("GET"))).status).toBe(401);
    expect((await login()).status).toBe(401);
  });

  it("protects every data route, including from customer sessions", async () => {
    const params = Promise.resolve({ id: "a".repeat(64) });
    const calls = () => [
      session(request("GET")),
      listOrders(request("GET")),
      getOrder(request("GET"), { params }),
      getReceipt(request("GET"), { params }),
      changeStatus(request("POST", {}), { params }),
      changePayment(request("POST", {}), { params }),
      getStock(request("GET")),
      setStock(request("POST", {})),
    ];
    for (const response of await Promise.all(calls()))
      expect(response.status).toBe(401);
    // A customer token is worthless even when renamed to the admin cookie.
    const token = "b".repeat(64);
    state.tables.set(
      "customer_sessions",
      new Map([[token, { _id: token, customerId: "c" }]]),
    );
    state.cookies.set(sessionCookie, { value: token });
    state.cookies.set(adminCookie, { value: token });
    for (const response of await Promise.all(calls()))
      expect(response.status).toBe(401);
  });

  it("checks the origin of changes made with a valid session", async () => {
    await login();
    const response = await setStock(
      request(
        "POST",
        { productId: "preview-hair-oil", expected: 1, quantity: 2 },
        { Origin: "https://evil.test" },
      ),
    );
    expect(response.status).toBe(403);
  });
});
