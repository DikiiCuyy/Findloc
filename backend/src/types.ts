import type { Request } from 'express';

export type UserRole = 'admin' | 'owner' | 'user';

export interface AuthUser {
  userId: number;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}
