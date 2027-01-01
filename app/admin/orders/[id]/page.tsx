import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { OrderDetail } from "@/components/admin/order-detail";

export const metadata = { title: "Order" };
export default async function AdminOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9]{64}$/.test(id)) notFound();
  return (
    <AdminShell title={"Order HL-" + id.slice(0, 12).toUpperCase()}>
      <OrderDetail id={id} />
    </AdminShell>
  );
}
