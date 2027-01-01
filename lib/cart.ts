import { products } from "@/content/products";
import { site } from "@/content/site";
export type CartItem = { id: string; quantity: number };
/** Units available to sell, keyed by single-product ID. */
export type StockLevels = Record<string, number>;

/** The checkout API accepts at most this many units per line. */
export const maxLineQuantity = 100;

/** The single products, and units of each, that one item takes from stock. */
export function stockParts(id: string) {
  const product = products.find((item) => item.id === id);
  if (!product) return [];
  return product.bundleComponents ?? [{ productId: id, quantity: 1 }];
}

/** Total units of each single product needed by the whole cart. */
export function stockNeeded(items: CartItem[]) {
  const needed = new Map<string, number>();
  for (const item of items)
    for (const part of stockParts(item.id))
      needed.set(
        part.productId,
        (needed.get(part.productId) ?? 0) + item.quantity * part.quantity,
      );
  return Array.from(needed, ([productId, quantity]) => ({
    productId,
    quantity,
  })).sort((a, b) => a.productId.localeCompare(b.productId));
}

/**
 * How many of this item fit beside the other cart lines. Without stock levels
 * only the line limit applies; the server checks stock when an order is placed.
 */
export function availableUnits(
  id: string,
  items: CartItem[],
  stock: StockLevels | null,
) {
  const parts = stockParts(id);
  if (!parts.length) return 0;
  if (!stock) return maxLineQuantity;
  const used = new Map(
    stockNeeded(items.filter((item) => item.id !== id)).map((part) => [
      part.productId,
      part.quantity,
    ]),
  );
  return Math.max(
    0,
    Math.min(
      maxLineQuantity,
      ...parts.map((part) =>
        Math.floor(
          ((stock[part.productId] ?? 0) - (used.get(part.productId) ?? 0)) /
            part.quantity,
        ),
      ),
    ),
  );
}

export function cleanCart(
  value: unknown,
  stock: StockLevels | null = null,
): CartItem[] {
  if (!Array.isArray(value)) return [];
  const items: CartItem[] = [];
  for (const entry of value.slice(0, 100)) {
    if (
      !entry ||
      typeof entry !== "object" ||
      typeof entry.id !== "string" ||
      !Number.isSafeInteger(entry.quantity) ||
      entry.quantity <= 0 ||
      items.some((item) => item.id === entry.id)
    )
      continue;
    const quantity = Math.min(
      entry.quantity,
      availableUnits(entry.id, items, stock),
    );
    if (quantity > 0) items.push({ id: entry.id, quantity });
  }
  return items;
}

export function cartTotals(items: CartItem[]) {
  const lines = cleanCart(items).map((item) => ({
    ...item,
    product: products.find((p) => p.id === item.id)!,
  }));
  const subtotal = lines.reduce(
    (sum, line) => sum + line.product.pricePaisa * line.quantity,
    0,
  );
  const delivery =
    !lines.length || lines.some((line) => line.product.shippingIncluded)
      ? 0
      : site.shipping.feePaisa;
  return { lines, subtotal, delivery, total: subtotal + delivery };
}
