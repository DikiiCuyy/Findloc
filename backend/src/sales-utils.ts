export interface PricedItem {
  itemId: number;
  name: string;
  price: number;
  quantity: number;
}

export interface SaleLine extends PricedItem {
  lineTotal: number;
}

export function calculateSaleLines(items: PricedItem[]): { subtotal: number; lines: SaleLine[] } {
  if (items.length < 1 || items.length > 50) {
    throw new Error('Transaksi harus berisi 1 sampai 50 produk.');
  }

  const lines = items.map((item) => {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 999) {
      throw new Error('Jumlah produk harus berupa bilangan bulat positif.');
    }
    if (!Number.isSafeInteger(item.price) || item.price < 0) {
      throw new Error('Harga produk tidak valid.');
    }
    const lineTotal = item.price * item.quantity;
    if (!Number.isSafeInteger(lineTotal)) {
      throw new Error('Nilai total produk melebihi batas.');
    }
    return { ...item, lineTotal };
  });
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  if (!Number.isSafeInteger(subtotal)) {
    throw new Error('Nilai total transaksi melebihi batas.');
  }
  return { subtotal, lines };
}
