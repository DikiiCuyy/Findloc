import { Router } from 'express';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { config } from '../config.js';
import { pool, query, withTransaction } from '../db.js';
import { imageUpload, saveImage, deleteImage } from '../image-upload.js';
import { authenticate, allowRoles } from '../middleware.js';
import { isPremiumPlanCode, PREMIUM_PLANS, promotionEntitlementError } from '../premium-utils.js';
import type { AuthRequest } from '../types.js';

const router = Router();
router.use(authenticate, allowRoles('owner'));

async function ownsBusiness(umkmId: number, ownerId: number): Promise<boolean> {
  const rows = await query<RowDataPacket[]>(
    'SELECT umkm_id FROM umkm WHERE umkm_id = :umkmId AND owner_id = :ownerId',
    { umkmId, ownerId },
  );
  return rows.length > 0;
}

router.get('/business/:id/premium', async (req: AuthRequest, res, next) => {
  const umkmId = Number(req.params.id);
  if (!Number.isInteger(umkmId) || !req.user) {
    res.status(400).json({ error: 'ID usaha tidak valid.' });
    return;
  }
  try {
    if (!(await ownsBusiness(umkmId, req.user.userId))) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }

    const [active, scheduled, pending, history] = await Promise.all([
      query<RowDataPacket[]>(
        `SELECT payment_id AS id, plan_code AS planCode, amount, starts_at AS startsAt,
                expires_at AS expiresAt, promotions_used AS promotionsUsed
         FROM premium_payments
         WHERE umkm_id = :umkmId AND status = 'approved'
           AND starts_at <= UTC_TIMESTAMP() AND expires_at > UTC_TIMESTAMP()
         ORDER BY starts_at DESC LIMIT 1`,
        { umkmId },
      ),
      query<RowDataPacket[]>(
        `SELECT payment_id AS id, plan_code AS planCode, amount, starts_at AS startsAt,
                expires_at AS expiresAt
         FROM premium_payments
         WHERE umkm_id = :umkmId AND status = 'approved' AND starts_at > UTC_TIMESTAMP()
         ORDER BY starts_at LIMIT 1`,
        { umkmId },
      ),
      query<RowDataPacket[]>(
        `SELECT payment_id AS id, plan_code AS planCode, amount, created_at AS createdAt
         FROM premium_payments WHERE umkm_id = :umkmId AND status = 'pending'
         ORDER BY created_at DESC LIMIT 1`,
        { umkmId },
      ),
      query<RowDataPacket[]>(
        `SELECT payment_id AS id, plan_code AS planCode, amount, status,
                admin_note AS adminNote, created_at AS createdAt,
                starts_at AS startsAt, expires_at AS expiresAt,
                CASE
                  WHEN status = 'approved' AND starts_at > UTC_TIMESTAMP() THEN 'scheduled'
                  WHEN status = 'approved' AND expires_at <= UTC_TIMESTAMP() THEN 'expired'
                  WHEN status = 'approved' THEN 'active'
                  ELSE status
                END AS entitlementStatus
         FROM premium_payments WHERE umkm_id = :umkmId
         ORDER BY created_at DESC LIMIT 10`,
        { umkmId },
      ),
    ]);

    res.json({
      paymentInstructions: config.PREMIUM_PAYMENT_INSTRUCTIONS,
      active: active[0] ?? null,
      scheduled: scheduled[0] ?? null,
      pending: pending[0] ?? null,
      history,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/business/:id/premium-payments', imageUpload('proof', 'Ukuran bukti pembayaran maksimal 5 MB.'), async (req: AuthRequest, res, next) => {
  const umkmId = Number(req.params.id);
  const parsed = z.object({ planCode: z.enum(['1_month', '3_months']) }).safeParse(req.body);
  if (!Number.isInteger(umkmId) || !parsed.success || !req.user || !req.file) {
    res.status(400).json({ error: 'Pilih paket dan unggah bukti pembayaran yang valid.' });
    return;
  }

  try {
    if (!(await ownsBusiness(umkmId, req.user.userId))) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }
    const proofFile = await saveImage(req.file, 'premium-payments');
    try {
      const paymentId = await withTransaction(async (connection) => {
        await connection.execute(
          'SELECT umkm_id FROM umkm WHERE umkm_id = ? AND owner_id = ? FOR UPDATE',
          [umkmId, req.user!.userId],
        );
        const [pendingRows] = await connection.execute<RowDataPacket[]>(
          `SELECT payment_id FROM premium_payments
           WHERE umkm_id = ? AND status = 'pending' LIMIT 1 FOR UPDATE`,
          [umkmId],
        );
        if (pendingRows.length > 0) return null;

        const plan = PREMIUM_PLANS[parsed.data.planCode];
        const [result] = await connection.execute<ResultSetHeader>(
          `INSERT INTO premium_payments (umkm_id, owner_id, plan_code, amount, proof_file)
           VALUES (?, ?, ?, ?, ?)`,
          [umkmId, req.user!.userId, parsed.data.planCode, plan.amount, proofFile],
        );
        return result.insertId;
      });

      if (paymentId === null) {
        await deleteImage(proofFile, 'premium-payments');
        res.status(409).json({ error: 'Masih ada pembayaran paket yang menunggu verifikasi admin.' });
        return;
      }
      res.status(201).json({ id: paymentId, status: 'pending' });
    } catch (error) {
      await deleteImage(proofFile, 'premium-payments');
      throw error;
    }
  } catch (error) {
    next(error);
  }
});

router.post('/business/:id/promotions', imageUpload('image', 'Ukuran gambar promosi maksimal 5 MB.'), async (req: AuthRequest, res, next) => {
  const umkmId = Number(req.params.id);
  const parsed = z.object({
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(500).optional(),
    promotionType: z.enum(['discount', 'bundle', 'buy_x_get_y', 'happy_hour']),
    startDate: z.string().date(),
    endDate: z.string().date(),
  }).safeParse(req.body);
  if (!Number.isInteger(umkmId) || !parsed.success || !req.user || parsed.data.endDate < parsed.data.startDate) {
    res.status(400).json({ error: 'Data promosi atau periode tidak valid.' });
    return;
  }

  try {
    if (!(await ownsBusiness(umkmId, req.user.userId))) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }
    const imageFile = req.file ? await saveImage(req.file, 'promotions') : null;
    try {
      const result = await withTransaction(async (connection) => {
        const [payments] = await connection.execute<RowDataPacket[]>(
          `SELECT payment_id, plan_code, starts_at, expires_at, promotions_used
           FROM premium_payments
           WHERE umkm_id = ? AND status = 'approved'
             AND starts_at <= UTC_TIMESTAMP() AND expires_at > UTC_TIMESTAMP()
           ORDER BY starts_at DESC LIMIT 1 FOR UPDATE`,
          [umkmId],
        );
        const payment = payments[0];
        if (!payment || !isPremiumPlanCode(payment.plan_code)) {
          return { error: 'Paket premium usaha belum aktif. Ajukan paket dan tunggu persetujuan admin.' } as const;
        }

        const entitlementError = promotionEntitlementError(
          payment.plan_code,
          Number(payment.promotions_used),
          Boolean(req.file),
        );
        if (entitlementError) {
          return { error: entitlementError } as const;
        }

        const startsAt = new Date(payment.starts_at);
        const expiresAt = new Date(payment.expires_at);
        if (parsed.data.startDate < startsAt.toISOString().slice(0, 10) ||
            parsed.data.endDate > expiresAt.toISOString().slice(0, 10)) {
          return { error: 'Periode promosi harus berada dalam masa aktif paket premium.' } as const;
        }

        const [insert] = await connection.execute<ResultSetHeader>(
          `INSERT INTO promotions
             (umkm_id, title, description, promotion_type, image, premium_payment_id,
              start_date, end_date, is_sponsored)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
          [
            umkmId, parsed.data.title, parsed.data.description ?? null, parsed.data.promotionType,
            imageFile, payment.payment_id, parsed.data.startDate, parsed.data.endDate,
          ],
        );
        await connection.execute(
          'UPDATE premium_payments SET promotions_used = promotions_used + 1 WHERE payment_id = ?',
          [payment.payment_id],
        );
        return { id: insert.insertId } as const;
      });

      if ('error' in result) {
        if (imageFile) await deleteImage(imageFile, 'promotions');
        res.status(403).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    } catch (error) {
      if (imageFile) await deleteImage(imageFile, 'promotions');
      throw error;
    }
  } catch (error) {
    next(error);
  }
});

export default router;
