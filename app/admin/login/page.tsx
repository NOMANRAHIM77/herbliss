import { AdminLogin } from "@/components/admin/admin-login";

export const metadata = { title: "Log in" };
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  // Return only to the admin's own screens.
  const safe =
    typeof next === "string" &&
    /^\/admin\/(?:orders(?:\/[a-f0-9]{64})?|stock)(?:\?[^#\\]*)?$/.test(next);
  return <AdminLogin next={safe ? next : "/admin/orders"} />;
}
