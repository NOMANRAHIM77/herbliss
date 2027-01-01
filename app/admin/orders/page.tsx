import { AdminShell } from "@/components/admin/admin-shell";
import { OrderList, type OrderFilters } from "@/components/admin/order-list";

export const metadata = { title: "Orders" };
export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const read = (key: keyof OrderFilters) => {
    const value = params[key];
    return typeof value === "string" ? value : "";
  };
  const filters: OrderFilters = {
    q: read("q"),
    status: read("status"),
    payment: read("payment"),
    page: read("page"),
  };
  return (
    <AdminShell title="Orders">
      <OrderList key={JSON.stringify(filters)} filters={filters} />
    </AdminShell>
  );
}
