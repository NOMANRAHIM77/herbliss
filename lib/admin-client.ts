"use client";
import { useCallback, useEffect, useState } from "react";

export class AdminRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Call the admin API. An expired session returns the vendor to the login page. */
export async function adminRequest<Result>(
  path: string,
  body?: object,
): Promise<Result> {
  const response = await fetch("/api/admin" + path, {
    cache: "no-store",
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  }).catch(() => {
    throw new AdminRequestError(
      "Could not connect. Check your internet and try again.",
      0,
    );
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    if (response.status === 401 && !path.startsWith("/auth/"))
      window.location.replace(
        "/admin/login?next=" +
          encodeURIComponent(window.location.pathname + window.location.search),
      );
    throw new AdminRequestError(
      result?.error ?? "The store service is unavailable. Please try again.",
      response.status,
    );
  }
  return result;
}

/** Load one admin resource, keeping the last data visible during a reload. */
export function useAdminData<Result>(path: string) {
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    adminRequest<Result>(path).then(
      (result) => {
        if (!current) return;
        setData(result);
        setError("");
      },
      (failure: Error) => {
        if (current) setError(failure.message);
      },
    );
    return () => {
      current = false;
    };
  }, [path, attempt]);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return { data, setData, error, reload };
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
