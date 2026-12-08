import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { CatalogItem } from './types';

export interface CartLine extends CatalogItem {
  quantity: number;
  umkmId: number;
  businessName: string;
}

interface CartContextValue {
  lines: CartLine[];
  count: number;
  total: number;
  add: (item: CatalogItem, umkmId: number, businessName: string) => boolean;
  change: (itemId: number, delta: number) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const value = useMemo<CartContextValue>(() => ({
    lines,
    count: lines.reduce((sum, line) => sum + line.quantity, 0),
    total: lines.reduce((sum, line) => sum + line.quantity * line.price, 0),
    add(item, umkmId, businessName) {
      if (lines.length && lines[0]?.umkmId !== umkmId) return false;
      setLines((current) => {
        const found = current.find((line) => line.id === item.id);
        return found
          ? current.map((line) => line.id === item.id ? { ...line, quantity: line.quantity + 1 } : line)
          : [...current, { ...item, quantity: 1, umkmId, businessName }];
      });
      return true;
    },
    change(itemId, delta) {
      setLines((current) => current
        .map((line) => line.id === itemId ? { ...line, quantity: line.quantity + delta } : line)
        .filter((line) => line.quantity > 0));
    },
    clear() {
      setLines([]);
    },
  }), [lines]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart harus digunakan di dalam CartProvider.');
  return context;
}
