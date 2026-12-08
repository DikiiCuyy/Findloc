export const promotionTypes = [
  { value: 'discount', label: 'Diskon / potongan harga' },
  { value: 'bundle', label: 'Bundling / paket produk' },
  { value: 'buy_x_get_y', label: 'Beli X gratis Y' },
  { value: 'happy_hour', label: 'Promo jam tertentu' },
] as const;

export type PromotionType = (typeof promotionTypes)[number]['value'];

export function promotionTypeLabel(type: string): string {
  return promotionTypes.find((item) => item.value === type)?.label ?? type;
}
