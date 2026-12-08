import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { pool, query } from '../db.js';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import type { UserRole } from '../types.js';

const router = Router();
const credentialsSchema = z.object({
  email: z.string().email().max(150),
  password: z.string().min(8).max(128),
});

router.post('/register', async (req, res, next) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().email().max(150),
    password: z.string().min(8).max(128),
    phone: z.string().trim().max(20).optional(),
    role: z.enum(['user', 'owner']).default('user'),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Periksa kembali nama, email, nomor telepon, dan kata sandi.' });
    return;
  }

  try {
    const { name, email, password, phone, role } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO users (name, email, password_hash, role, phone)
       VALUES (:name, :email, :passwordHash, :role, :phone)`,
      { name, email: email.toLowerCase(), passwordHash, role, phone: phone ?? null },
    );
    const userId = result.insertId;
    const user = { userId, name, email: email.toLowerCase(), role };
    const token = jwt.sign(user, config.JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
      return;
    }
    next(error);
  }
});

router.post('/login', async (req, res, next) => {
  const parsed = credentialsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email atau kata sandi tidak valid.' });
    return;
  }

  try {
    const [user] = await query<(RowDataPacket & {
      user_id: number; name: string; email: string; password_hash: string; role: UserRole;
    })[]>(
      `SELECT user_id, name, email, password_hash, role
       FROM users WHERE email = :email LIMIT 1`,
      { email: parsed.data.email.toLowerCase() },
    );

    const hash = user?.password_hash.replace(/^\$2y\$/, '$2b$');
    const valid = hash ? await bcrypt.compare(parsed.data.password, hash) : false;
    if (!user || !valid) {
      res.status(401).json({ error: 'Email atau kata sandi salah.' });
      return;
    }

    const account = {
      userId: user.user_id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
    const token = jwt.sign(account, config.JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: account });
  } catch (error) {
    next(error);
  }
});

export default router;
