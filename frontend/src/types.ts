export type UserRole = 'admin' | 'owner' | 'user';

export interface User {
  userId: number;
  name: string;
  email: string;
  role: UserRole;
}

export interface Business {
  id: number;
  name: string;
  description: string | null;
  address: string;
  phone: string;
  openingHours: string;
  priceMin: number;
  priceMax: number;
  photo: string | null;
  longitude: number;
  latitude: number;
  category: string;
  categoryIcon: string;
  categoryColor: string;
  rating: number;
  reviewCount: number;
  distanceKm: number | null;
  isPremium: boolean;
  hasPromotion: boolean;
  verificationStatus?: string;
}

export interface CatalogItem {
  id: number;
  name: string;
  description?: string | null;
  price: number;
  photo?: string | null;
}

export interface Sale {
  id: number;
  code: string;
  status: string;
  channel?: string;
  total: number;
  createdAt: string;
  businessName: string;
  customerName?: string | null;
  paymentMethod?: string;
  paymentStatus?: string;
  items?: Array<{ name: string; quantity: number; lineTotal: number }>;
}

export interface ApiError {
  error?: string;
}
