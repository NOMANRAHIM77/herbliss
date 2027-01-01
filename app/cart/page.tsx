import { CartView } from "@/components/cart-view";
import { StorePage } from "@/components/store-page";
export const metadata = { title: "Your cart", robots: { index: false } };
export default function CartPage() {
  return (
    <StorePage title="Your cart">
      <CartView />
    </StorePage>
  );
}
