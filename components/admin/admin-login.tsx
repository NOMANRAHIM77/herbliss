"use client";
import { useEffect, useState } from "react";
import { fieldClass } from "@/components/admin/admin-ui";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { adminRequest } from "@/lib/admin-client";

export function AdminLogin({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    // Skip the form when this browser already has a session.
    fetch("/api/admin/session", { cache: "no-store" }).then(
      (response) => {
        if (response.ok) window.location.replace(next);
      },
      () => {},
    );
  }, [next]);
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10"
    >
      <BrandMark />
      <h1 className="mt-8 mb-6 text-2xl font-semibold tracking-tight">
        Store admin
      </h1>
      <form
        className="space-y-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const form = new FormData(event.currentTarget);
          setBusy(true);
          setError("");
          try {
            await adminRequest("/auth/login", Object.fromEntries(form));
            window.location.replace(next);
          } catch (failure) {
            setError(
              failure instanceof Error ? failure.message : "Please try again.",
            );
            setBusy(false);
          }
        }}
      >
        <label className="block text-sm font-medium">
          Email address
          <input
            className={fieldClass}
            name="email"
            type="email"
            autoComplete="username"
            required
            maxLength={254}
          />
        </label>
        <label className="block text-sm font-medium">
          Password
          <input
            className={fieldClass}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
          />
        </label>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Logging in…" : "Log in"}
        </Button>
      </form>
    </main>
  );
}
