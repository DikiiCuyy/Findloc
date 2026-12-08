import { Router } from 'express';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import path from 'node:path';
import { z } from 'zod';
import { query, withTransaction } from '../db.js';
import { imageDirectory } from '../image-upload.js';
import { authenticate, allowRoles } from '../middleware.js';
import { addUtcMonths, isPremiumPlanCode, PREMIUM_PLANS } from '../premium-utils.js';
import type { AuthRequest } from '../types.js';

const router = Router();
router.use(authenticate, allowRoles('admin'));

router.get('/premium-payments', async (_req, res, next) => {
  try {
    const payments = await query<RowDataPacket[]>(
      `SELECT p.payment_id AS id, p.plan_code AS planCode, p.amount, p.status,
              p.admin_note AS adminNote, p.created_at AS createdAt,
              p.reviewed_at AS reviewedAt, p.starts_at AS startsAt, p.expires_at AS expiresAt,
              CASE
                WHEN p.status = 'approved' AND p.starts_at > UTC_TIMESTAMP() THEN 'scheduled'
                WHEN p.status = 'approved' AND p.expires_at <= UTC_TIMESTAMP() THEN 'expired'
                WHEN p.status = 'approved' THEN 'active'
                ELSE p.status
              END AS entitlementStatus,
              m.umkm_id AS umkmId, m.name AS businessName, owner.name AS ownerName,
              p.proof_file AS proofFile
       FROM premium_payments p
       JOIN umkm m ON m.umkm_id = p.umkm_id
       JOIN users owner ON owner.user_id = p.owner_id
       ORDER BY FIELD(p.status, 'pending', 'approved', 'rejected'), p.created_at DESC
       LIMIT 500`,
    );
    res.json(payments.map(({ proofFile, ...payment }) => ({
      ...payment,
      proofUrl: `/admin/premium-payments/${payment.id}/proof`,
      proofAvailable: typeof proofFile === 'string' && /^[\da-f-]{36}\.(?:jpg|png|webp)$/i.test(proofFile),
    })));
  } catch (error) {
    next(error);
  }
});

router.get('/premium-payments/:id/proof', async (req, res, next) => {
  const paymentId = Number(req.params.id);
  if (!Number.isInteger(paymentId) || paymentId < 1) {
    res.status(400).json({ error: 'ID pembayaran tidak valid.' });
    return;
  }
  try {
    const payments = await query<RowDataPacket[]>(
      'SELECT proof_file FROM premium_payments WHERE payment_id = :paymentId',
      { paymentId },
    );
    const filename = payments[0]?.proof_file;
    if (typeof filename !== 'string' || !/^[\da-f-]{36}\.(?:jpg|png|webp)$/i.test(filename)) {
      res.status(404).json({ error: 'Bukti pembayaran tidak ditemukan.' });
      return;
    }
    res.sendFile(path.join(imageDirectory('premium-payments'), filename), (error) => {
      if (!error) return;
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT' && !res.headersSent) {
        res.status(404).json({ error: 'Berkas bukti pembayaran tidak ditemukan.' });
        return;
      }
      next(error);
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/premium-payments/:id/review', async (req: AuthRequest, res, next) => {
  const paymentId = Number(req.params.id);
  const parsed = z.object({
    status: z.enum(['approved', 'rejected']),
    adminNote: z.string().trim().max(500).optional(),
  }).safeParse(req.body);
  if (!Number.isInteger(paymentId) || paymentId < 1 || !parsed.success || !req.user) {
    res.status(400).json({ error: 'Keputusan pembayaran tidak valid.' });
    return;
  }

  try {
    const rows = await query<RowDataPacket[]>(
      'SELECT umkm_id FROM premium_payments WHERE payment_id = :paymentId',
      { paymentId },
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'Pembayaran tidak ditemukan.' });
      return;
    }
    const umkmId = Number(rows[0].umkm_id);
    const reviewResult = await withTransaction(async (connection) => {
      await connection.execute('SELECT umkm_id FROM umkm WHERE umkm_id = ? FOR UPDATE', [umkmId]);
      const [payments] = await connection.execute<RowDataPacket[]>(
        `SELECT payment_id, umkm_id, plan_code, amount, status
         FROM premium_payments WHERE payment_id = ? FOR UPDATE`,
        [paymentId],
      );
      const payment = payments[0];
      if (!payment) return { ok: false, error: 'Pembayaran tidak ditemukan.', httpStatus: 404 } as const;
      if (payment.status !== 'pending') {
        return { ok: false, error: 'Pembayaran ini sudah ditinjau admin.', httpStatus: 409 } as const;
      }

      const now = new Date();
      if (parsed.data.status === 'rejected') {
        await connection.execute<ResultSetHeader>(
          `UPDATE premium_payments
           SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = ?
           WHERE payment_id = ? AND status = 'pending'`,
          [parsed.data.adminNote ?? null, req.user!.userId, now, paymentId],
        );
        return { ok: true, status: 'rejected' } as const;
      }

      if (!isPremiumPlanCode(payment.plan_code)) {
        return { ok: false, error: 'Kode paket pembayaran tidak valid.', httpStatus: 409 } as const;
      }
      const plan = PREMIUM_PLANS[payment.plan_code];
      if (Number(payment.amount) !== plan.amount) {
        return { ok: false, error: 'Nominal pembayaran tidak sesuai dengan harga paket.', httpStatus: 409 } as const;
      }

      const [expiryRows] = await connection.execute<RowDataPacket[]>(
        `SELECT MAX(expires_at) AS latestExpiry
         FROM premium_payments
         WHERE umkm_id = ? AND status = 'approved' AND expires_at > ?`,
        [umkmId, now],
      );
      const previousExpiry = expiryRows[0]?.latestExpiry
        ? new Date(expiryRows[0].latestExpiry)
        : null;
      const startsAt = previousExpiry && previousExpiry > now ? previousExpiry : now;
      const expiresAt = addUtcMonths(startsAt, plan.months);

      await connection.execute<ResultSetHeader>(
        `UPDATE premium_payments
         SET status = 'approved', admin_note = ?, reviewed_by = ?, reviewed_at = ?,
             starts_at = ?, expires_at = ?
         WHERE payment_id = ? AND status = 'pending'`,
        [parsed.data.adminNote ?? null, req.user!.userId, now, startsAt, expiresAt, paymentId],
      );
      return { ok: true, status: 'approved', startsAt, expiresAt } as const;
    });

    if (!reviewResult.ok) {
      res.status(reviewResult.httpStatus).json({ error: reviewResult.error });
      return;
    }
    if (reviewResult.status === 'approved') {
      res.json({ status: reviewResult.status, startsAt: reviewResult.startsAt, expiresAt: reviewResult.expiresAt });
    } else {
      res.json({ status: reviewResult.status });
    }
  } catch (error) {
    next(error);
  }
});

export default router;
