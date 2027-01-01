import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | Herbliss admin" },
  robots: { index: false, follow: false },
};

/**
 * These pages contain no store data. Their components load it from
 * /api/admin/*, which checks the session and works on both hosts.
 */
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
