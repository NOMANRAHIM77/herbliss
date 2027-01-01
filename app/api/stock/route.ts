import { readStock } from "@/lib/inventory";

export const runtime = "nodejs";

/** Public stock levels for the storefront. Checkout makes the final decision. */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json({ stock: await readStock() }, { headers });
  } catch {
    return Response.json(
      { error: "Stock levels are temporarily unavailable." },
      { headers, status: 503 },
    );
  }
}
