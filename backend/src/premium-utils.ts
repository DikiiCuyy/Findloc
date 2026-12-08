export type PremiumPlanCode = '1_month' | '3_months';

export const PREMIUM_PLANS: Record<PremiumPlanCode, {
  name: string;
  months: number;
  amount: number;
  promotionLimit: number | null;
  imageUpload: boolean;
}> = {
  '1_month': { name: 'Epic', months: 1, amount: 20_000, promotionLimit: 1, imageUpload: false },
  '3_months': { name: 'Mythic', months: 3, amount: 50_000, promotionLimit: null, imageUpload: true },
};

export function isPremiumPlanCode(value: unknown): value is PremiumPlanCode {
  return value === '1_month' || value === '3_months';
}

export function promotionEntitlementError(
  planCode: PremiumPlanCode,
  promotionsUsed: number,
  hasImage: boolean,
): string | null {
  const plan = PREMIUM_PLANS[planCode];
  if (hasImage && !plan.imageUpload) return 'Unggah gambar promosi hanya tersedia untuk paket Mythic.';
  if (plan.promotionLimit !== null && promotionsUsed >= plan.promotionLimit) {
    return 'Paket Epic hanya mencakup satu posting promosi selama masa aktif.';
  }
  return null;
}

export function addUtcMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

