"use client";
import { useCart } from "@/components/cart-provider";
import { availableUnits } from "@/lib/cart";

export function SoldOutBadge({ id }: { id: string }) {
  const { stock } = useCart();
  if (availableUnits(id, [], stock) > 0) return null;
  return (
    <span className="bg-foreground absolute bottom-2 left-2 z-10 rounded-full px-3 py-1.5 text-xs font-semibold text-white">
      Sold out
    </span>
  );
}
