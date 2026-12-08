import { z } from 'zod';

export const ownerBusinessProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  categoryId: z.number().int().positive(),
  description: z.string().trim().max(5000).transform((value) => value || null),
  address: z.string().trim().min(3).max(255),
  phone: z.string().trim().max(20),
  openingHours: z.string().trim().max(120),
  priceMin: z.number().int().nonnegative(),
  priceMax: z.number().int().nonnegative(),
  longitude: z.number().min(-180).max(180),
  latitude: z.number().min(-90).max(90),
}).refine((profile) => profile.priceMax >= profile.priceMin, {
  path: ['priceMax'],
  message: 'Harga maksimum harus sama dengan atau lebih besar dari harga minimum.',
});

export type OwnerBusinessProfile = z.infer<typeof ownerBusinessProfileSchema>;
