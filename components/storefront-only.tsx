"use client";
import { usePathname } from "next/navigation";

export function useIsAdmin() {
  const pathname = usePathname();
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/** Shop header, footer and promotions stay off the vendor's admin screens. */
export function StorefrontOnly({ children }: { children: React.ReactNode }) {
  return useIsAdmin() ? null : children;
}
