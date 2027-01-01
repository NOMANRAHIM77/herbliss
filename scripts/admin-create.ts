import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { config } from "dotenv";
import mongoose from "mongoose";
import { z } from "zod";
import { EnvironmentValidationError, formatEnvError } from "../lib/env-schema";

config({ path: ".env.local", quiet: true });

/** Ask in the terminal, never in arguments, which shells save in history. */
async function main() {
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const prompt = createInterface({
    input: process.stdin,
    output,
    terminal: process.stdin.isTTY,
  });
  // One iterator keeps every line when input is piped in at once.
  const lines = prompt[Symbol.asyncIterator]();
  async function ask(question: string, secret = false) {
    process.stdout.write(question);
    hidden = secret;
    const { value } = await lines.next();
    if (hidden) process.stdout.write("\n");
    hidden = false;
    return String(value ?? "");
  }

  try {
    const { connectDB } = await import("../lib/db");
    const { minAdminPassword, saveAdmin } = await import("../lib/admin-auth");
    const { connection } = await connectDB();
    console.info(`Database: ${connection.name} on ${connection.host}`);
    const email = z
      .email()
      .max(254)
      .safeParse((await ask("Admin email: ")).trim().toLowerCase());
    if (!email.success) throw new InputError("Enter a valid email address.");
    const password = await ask(
      `Password (at least ${minAdminPassword} characters, hidden): `,
      true,
    );
    if (password.length < minAdminPassword || password.length > 128)
      throw new InputError(
        `Use a password of ${minAdminPassword} to 128 characters.`,
      );
    if ((await ask("Repeat the password: ", true)) !== password)
      throw new InputError("The passwords don't match.");
    const result = await saveAdmin(email.data, password);
    console.info(
      result === "created"
        ? "Admin account created. Log in at /admin."
        : "Password replaced. Existing admin sessions were logged out.",
    );
  } finally {
    prompt.close();
    await mongoose.disconnect();
  }
}

class InputError extends Error {}

main().catch((error) => {
  console.error(
    error instanceof EnvironmentValidationError
      ? formatEnvError(error)
      : error instanceof InputError
        ? error.message
        : "The admin account could not be saved. Check Atlas network access and MONGODB_URI in .env.local.",
  );
  process.exitCode = 1;
});
