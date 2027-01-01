import { z } from "zod";
import { site } from "@/content/site";
import { maxLineQuantity } from "@/lib/cart";

/** Order facts only: customer details stay behind the admin login. */
export const orderAlertSchema = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  reference: z.string().regex(/^HL-[A-F0-9]{12}$/),
  method: z.enum(site.payments.methods),
  total: z.number().int().min(0).max(10_000_000_000),
  items: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z0-9-]{1,100}$/),
        quantity: z.number().int().min(1).max(maxLineQuantity),
      }),
    )
    .min(1)
    .max(20),
});
export type OrderAlert = z.infer<typeof orderAlertSchema>;
