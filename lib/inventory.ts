import "server-only";
import type mongoose from "mongoose";
import { products } from "@/content/products";
import type { StockLevels } from "@/lib/cart";
import { connectDB } from "@/lib/db";

type InventoryRecord = {
  _id: string;
  quantity: number;
  updatedAt: Date;
  updatedBy?: string;
};
export type StockPart = { productId: string; quantity: number };

export const stockedProducts = products.filter(
  (item) => !item.bundleComponents,
);

export class OutOfStockError extends Error {
  constructor(
    readonly productId: string,
    readonly available: number,
  ) {
    super("Not enough stock.");
  }
}

async function inventory() {
  const { connection } = await connectDB();
  if (!connection.db) throw new Error("Stock storage is unavailable.");
  return connection.db.collection<InventoryRecord>("inventory");
}

/** Current units, creating any missing product from its starting stock once. */
export async function readStock(): Promise<StockLevels> {
  const records = await inventory();
  const ids = stockedProducts.map((item) => item.id);
  let found = await records.find({ _id: { $in: ids } }).toArray();
  if (found.length < ids.length) {
    const missing = records.bulkWrite(
      stockedProducts.map((item) => ({
        updateOne: {
          filter: { _id: item.id },
          update: {
            $setOnInsert: {
              quantity: item.initialStock ?? 0,
              updatedAt: new Date(),
            },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    // Another request may be creating the same records.
    await missing.catch((error) => {
      if (error?.code !== 11000) throw error;
    });
    found = await records.find({ _id: { $in: ids } }).toArray();
  }
  return Object.fromEntries(found.map((item) => [item._id, item.quantity]));
}

/** Take units inside the order's transaction, or throw so nothing is saved. */
export async function takeStock(
  parts: StockPart[],
  session: mongoose.mongo.ClientSession,
) {
  const records = await inventory();
  for (const { productId, quantity } of parts) {
    const result = await records.updateOne(
      { _id: productId, quantity: { $gte: quantity } },
      { $inc: { quantity: -quantity }, $set: { updatedAt: new Date() } },
      { session },
    );
    if (!result.matchedCount) {
      const left = await records.findOne({ _id: productId }, { session });
      throw new OutOfStockError(productId, left?.quantity ?? 0);
    }
  }
}

export async function returnStock(
  parts: StockPart[],
  session: mongoose.mongo.ClientSession,
) {
  const records = await inventory();
  for (const { productId, quantity } of parts)
    await records.updateOne(
      { _id: productId },
      { $inc: { quantity }, $set: { updatedAt: new Date() } },
      { session },
    );
}

/** Save a counted quantity only if no sale changed it since it was displayed. */
export async function setStock(
  productId: string,
  expected: number,
  quantity: number,
  admin: string,
) {
  const records = await inventory();
  const result = await records.updateOne(
    { _id: productId, quantity: expected },
    { $set: { quantity, updatedAt: new Date(), updatedBy: admin } },
  );
  return result.matchedCount === 1;
}
