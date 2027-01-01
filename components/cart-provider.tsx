"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useIsAdmin } from "@/components/storefront-only";
import {
  availableUnits,
  cleanCart,
  type CartItem,
  type StockLevels,
} from "@/lib/cart";

const key = "herbliss-cart-v1";
const changed = "herbliss-cart-changed";
const empty: CartItem[] = [];
let lastRaw: string | null | undefined;
let snapshot: CartItem[] = empty;
let memory: CartItem[] = empty;
let memoryOnly = false;
function read() {
  if (memoryOnly) return memory;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== lastRaw) {
      lastRaw = raw;
      try {
        snapshot = cleanCart(raw ? JSON.parse(raw) : []);
      } catch {
        snapshot = empty;
      }
    }
    return snapshot;
  } catch {
    return memory;
  }
}
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(changed, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changed, listener);
  };
}
function write(items: CartItem[]) {
  memory = cleanCart(items);
  try {
    localStorage.setItem(key, JSON.stringify(memory));
  } catch {
    memoryOnly = true;
  }
  window.dispatchEvent(new Event(changed));
}
type CartContextValue = {
  items: CartItem[];
  ready: boolean;
  /** Null until loaded, or when stock can't be read; checkout still checks. */
  stock: StockLevels | null;
  refreshStock: () => Promise<void>;
  /** Reduce or remove lines that exceed the current stock. */
  fitToStock: () => void;
  add: (id: string, quantity?: number) => boolean;
  setQuantity: (id: string, quantity: number) => boolean;
  clear: () => void;
};
const CartContext = createContext<CartContextValue | null>(null);
const subscribeReady = () => () => {};
export function CartProvider({ children }: { children: React.ReactNode }) {
  const items = useSyncExternalStore(subscribe, read, () => empty);
  const ready = useSyncExternalStore(
    subscribeReady,
    () => true,
    () => false,
  );
  const isAdmin = useIsAdmin();
  const [stock, setStock] = useState<StockLevels | null>(null);
  const refreshStock = useCallback(async () => {
    try {
      const response = await fetch("/api/stock", { cache: "no-store" });
      if (!response.ok) throw new Error("Unavailable");
      const result: { stock: StockLevels } = await response.json();
      setStock(result.stock);
    } catch {
      // Never block shopping on old numbers; the server decides at checkout.
      setStock(null);
    }
  }, []);
  useEffect(() => {
    if (isAdmin) return;
    let last = 0;
    const refresh = () => {
      if (document.hidden || Date.now() - last < 30_000) return;
      last = Date.now();
      void refreshStock();
    };
    const first = setTimeout(refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [isAdmin, refreshStock]);

  function add(id: string, quantity = 1) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return false;
    const current = read();
    const existing = current.find((item) => item.id === id);
    const wanted = (existing?.quantity ?? 0) + quantity;
    if (wanted > availableUnits(id, current, stock)) return false;
    write(
      existing
        ? current.map((item) =>
            item.id === id ? { ...item, quantity: wanted } : item,
          )
        : [...current, { id, quantity }],
    );
    return true;
  }
  function setQuantity(id: string, quantity: number) {
    const current = read();
    const before = current.find((item) => item.id === id)?.quantity ?? 0;
    // Reducing a line is always allowed, even if it still exceeds stock.
    if (quantity > before && quantity > availableUnits(id, current, stock))
      return false;
    write(
      current
        .map((item) => (item.id === id ? { ...item, quantity } : item))
        .filter((item) => item.quantity > 0),
    );
    return true;
  }
  return (
    <CartContext.Provider
      value={{
        items,
        ready,
        stock,
        refreshStock,
        fitToStock: () => write(cleanCart(read(), stock)),
        add,
        setQuantity,
        clear: () => write(empty),
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("Cart provider is missing");
  return cart;
}
