"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { adminRequest } from "@/lib/admin-client";
import { cn } from "@/lib/utils";

const links = [
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/stock", label: "Stock" },
];

export function AdminShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [error, setError] = useState("");
  return (
    <>
      <header className="bg-secondary border-b">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3 sm:px-8">
          <Link
            href="/admin/orders"
            className="mr-auto inline-flex min-h-11 items-center gap-2"
          >
            <BrandMark compact />
            <span className="text-muted-foreground text-sm">Admin</span>
          </Link>
          <Button
            variant="ghost"
            className="px-3 sm:order-last"
            onClick={async () => {
              setError("");
              try {
                await adminRequest("/auth/logout", {});
                window.location.replace("/admin/login");
              } catch {
                setError("Could not log out. Please try again.");
              }
            }}
          >
            Log out
          </Button>
          <nav
            aria-label="Admin navigation"
            className="flex w-full gap-1 sm:w-auto"
          >
            {links.map(({ href, label }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold",
                    active ? "bg-primary" : "hover:bg-accent",
                  )}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
        {error && (
          <p role="alert" className="text-destructive mb-4 text-sm">
            {error}
          </p>
        )}
        <h1 className="mb-6 text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h1>
        {children}
      </main>
    </>
  );
}
