import type { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import type { AuthRequest, AuthUser, UserRole } from './types.js';

export function authenticate(req: AuthRequest, res: Response, next: NextFunction): void {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) {
    res.status(401).json({ error: 'Silakan masuk untuk melanjutkan.' });
    return;
  }

  try {
    req.user = jwt.verify(token, config.JWT_SECRET) as AuthUser;
    next();
  } catch {
    res.status(401).json({ error: 'Sesi tidak valid atau telah kedaluwarsa.' });
  }
}

export function allowRoles(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke fitur ini.' });
      return;
    }
    next();
  };
}
