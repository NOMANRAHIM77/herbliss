import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { connectDB } from "@/lib/db";

/** Store staff are separate from customers; no customer record grants access. */
type Admin = {
  _id: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
  passwordChangedAt: Date;
};
type AdminSession = { _id: string; adminId: string; expiresAt: Date };
type Attempt = { _id: string; count: number; expiresAt: Date };

export const adminCookie = "herbliss_admin";
export const minAdminPassword = 12;
const lifetime = 60 * 60 * 12;
const attemptWindow = 15 * 60_000;
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  // Only the admin API reads the session; pages load their data from it.
  path: "/api/admin",
} as const;
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");

async function collections() {
  const { connection } = await connectDB();
  if (!connection.db) throw new Error("Database unavailable");
  return {
    admins: connection.db.collection<Admin>("admins"),
    sessions: connection.db.collection<AdminSession>("admin_sessions"),
    attempts: connection.db.collection<Attempt>("admin_login_attempts"),
  };
}

/** Create an admin or replace their password, ending every existing session. */
export async function saveAdmin(email: string, password: string) {
  const { admins, sessions } = await collections();
  const id = digest(email);
  const now = new Date();
  const passwordHash = await hashPassword(password);
  const result = await admins.updateOne(
    { _id: id },
    {
      $set: { email, passwordHash, passwordChangedAt: now },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
  await sessions.deleteMany({ adminId: id });
  return result.upsertedCount ? "created" : "updated";
}

/**
 * The limits are separate from the shop's, so customer traffic cannot lock the
 * vendor out. The tighter one is per client, so a stranger who knows the
 * vendor's address does not immediately block the vendor's own connection.
 */
async function allowAttempt(email: string, client: string) {
  const { attempts } = await collections();
  await attempts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const bucket = Math.floor(Date.now() / attemptWindow);
  for (const [key, limit] of [
    [digest(email + "|" + client), 10],
    [digest(email), 100],
  ] as const) {
    const entry = await attempts.findOneAndUpdate(
      { _id: key + ":" + bucket },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date((bucket + 2) * attemptWindow) },
      },
      { upsert: true, returnDocument: "after" },
    );
    if (!entry || entry.count > limit) return false;
  }
  return true;
}

export async function loginAdmin(
  email: string,
  password: string,
  client: string,
): Promise<"ok" | "invalid" | "limited"> {
  if (!(await allowAttempt(email, client))) return "limited";
  const { admins, sessions } = await collections();
  const admin = await admins.findOne({ _id: digest(email) });
  // Do equivalent password derivation even for an unknown email.
  const valid = await verifyPassword(
    password,
    admin?.passwordHash ?? "0".repeat(32) + ":" + "00".repeat(64),
  );
  if (!admin || !valid) return "invalid";

  await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const jar = await cookies();
  const old = jar.get(adminCookie)?.value;
  if (old) await sessions.deleteOne({ _id: digest(old) });
  const token = randomBytes(32).toString("hex");
  await sessions.insertOne({
    _id: digest(token),
    adminId: admin._id,
    expiresAt: new Date(Date.now() + lifetime * 1000),
  });
  jar.set(adminCookie, token, { ...cookieOptions, maxAge: lifetime });
  return "ok";
}

export async function currentAdmin(): Promise<{ email: string } | null> {
  const token = (await cookies()).get(adminCookie)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const { admins, sessions } = await collections();
  const session = await sessions.findOne({
    _id: digest(token),
    expiresAt: { $gt: new Date() },
  });
  if (!session) return null;
  const admin = await admins.findOne({ _id: session.adminId });
  return admin && { email: admin.email };
}

export async function logoutAdmin() {
  const jar = await cookies();
  const token = jar.get(adminCookie)?.value;
  if (token) {
    const { sessions } = await collections();
    await sessions.deleteOne({ _id: digest(token) });
  }
  jar.set(adminCookie, "", { ...cookieOptions, maxAge: 0 });
}
