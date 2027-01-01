import { AdminShell } from "@/components/admin/admin-shell";
import { StockManager } from "@/components/admin/stock-manager";

export const metadata = { title: "Stock" };
export default function AdminStockPage() {
  return (
    <AdminShell title="Stock">
      <StockManager />
    </AdminShell>
  );
}
