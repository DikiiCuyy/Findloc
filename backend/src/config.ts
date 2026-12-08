import 'dotenv/config';
import { z } from 'zod';

const configSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:5173'),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: z.string().default('root'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().default('findloc'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  DEMO_ADMIN_PASSWORD: z.string().min(12).default('AdminFindloc!2026'),
  DEMO_OWNER_PASSWORD: z.string().min(12).default('OwnerFindloc!2026'),
  PREMIUM_PAYMENT_INSTRUCTIONS: z.string().max(500).default(''),
});

export const config = configSchema.parse(process.env);
