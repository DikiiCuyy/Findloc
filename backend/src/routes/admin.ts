import { Router } from 'express';
import type { RowDataPacket } from 'mysql2';
import { pool, query } from '../db.js';
import { authenticate, allowRoles } from '../middleware.js';
import type { AuthRequest } from '../types.js';
import { z } from 'zod';

const router = Router();
router.use(authenticate, allowRoles('admin'));

router.get('/umkm', async (_req, res, next) => {
  try {
    const businesses = await query<RowDataPacket[]>(
      `SELECT u.umkm_id AS id, u.name, u.address, u.phone,
              u.verification_status AS verificationStatus, u.reject_note AS rejectNote,
              u.is_hidden AS isHidden, u.created_at AS createdAt, users.name AS ownerName,
              c.name AS category, COUNT(DISTINCT r.review_id) AS reviewCount
       FROM umkm u JOIN users ON users.user_id = u.owner_id
       JOIN categories c ON c.category_id = u.category_id
       LEFT JOIN reviews r ON r.umkm_id = u.umkm_id
       GROUP BY u.umkm_id ORDER BY u.created_at DESC`,
    );
    res.json(businesses);
  } catch (error) {
    next(error);
  }
});

router.patch('/umkm/:id/verification', async (req: AuthRequest, res, next) => {
  const id = Number(req.params.id);
  const parsed = z.object({
    status: z.enum(['pending', 'verified', 'rejected']),
    rejectNote: z.string().trim().max(255).optional(),
  }).safeParse(req.body);
  if (!Number.isInteger(id) || id < 1 || !parsed.success) {
    res.status(400).json({ error: 'Perubahan status verifikasi tidak valid.' });
    return;
  }
  try {
    const [result] = await pool.execute(
      `UPDATE umkm SET verification_status = :status, reject_note = :rejectNote
       WHERE umkm_id = :id`,
      {
        id,
        status: parsed.data.status,
        rejectNote: parsed.data.status === 'rejected' ? (parsed.data.rejectNote ?? null) : null,
      },
    );
    if ((result as { affectedRows: number }).affectedRows === 0) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }
    res.json({ message: 'Status verifikasi usaha diperbarui.' });
  } catch (error) {
    next(error);
  }
});

router.patch('/umkm/:id/visibility', async (_req, res, next) => {
  const id = Number(_req.params.id);
  const parsed = z.object({ hidden: z.boolean() }).safeParse(_req.body);
  if (!Number.isInteger(id) || id < 1 || !parsed.success) {
    res.status(400).json({ error: 'Data visibilitas tidak valid.' });
    return;
  }
  try {
    const [result] = await pool.execute(
      'UPDATE umkm SET is_hidden = :hidden WHERE umkm_id = :id',
      { id, hidden: parsed.data.hidden },
    );
    if ((result as { affectedRows: number }).affectedRows === 0) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }
    res.json({ message: 'Visibilitas usaha diperbarui.' });
  } catch (error) {
    next(error);
  }
});

router.get('/users', async (_req, res, next) => {
  try {
    const users = await query<RowDataPacket[]>(
      `SELECT user_id AS id, name, email, phone, role, created_at AS createdAt
       FROM users ORDER BY created_at DESC LIMIT 500`,
    );
    res.json(users);
  } catch (error) {
    next(error);
  }
});

router.get('/sales', async (_req, res, next) => {
  try {
    const sales = await query<RowDataPacket[]>(
      `SELECT s.sale_id AS id, s.sale_code AS code, s.channel, s.status,
              s.payment_method AS paymentMethod, s.payment_status AS paymentStatus,
              s.total, s.created_at AS createdAt, m.name AS businessName,
              customer.name AS customerName, owner.name AS ownerName
       FROM sales s JOIN umkm m ON m.umkm_id = s.umkm_id
       JOIN users owner ON owner.user_id = m.owner_id
       LEFT JOIN users customer ON customer.user_id = s.customer_id
       ORDER BY s.created_at DESC LIMIT 500`,
    );
    res.json(sales);
  } catch (error) {
    next(error);
  }
});

router.get('/catalog', async (_req, res, next) => {
  try {
    const items = await query<RowDataPacket[]>(
      `SELECT i.item_id AS id, i.name, i.description, i.price, m.name AS businessName
       FROM catalog_items i JOIN umkm m ON m.umkm_id = i.umkm_id ORDER BY m.name, i.name LIMIT 500`,
    );
    res.json(items);
  } catch (error) {
    next(error);
  }
});

router.get('/promotions', async (_req, res, next) => {
  try {
    const promotions = await query<RowDataPacket[]>(
      `SELECT p.promotion_id AS id, p.title, p.promotion_type AS promotionType, p.image,
              p.start_date AS startDate, p.end_date AS endDate,
              p.is_sponsored AS isSponsored, p.show_on_homepage AS showOnHomepage,
              m.name AS businessName
       FROM promotions p JOIN umkm m ON m.umkm_id = p.umkm_id ORDER BY p.start_date DESC`,
    );
    res.json(promotions);
  } catch (error) {
    next(error);
  }
});

router.patch('/promotions/:id/homepage', async (req, res, next) => {
  const id = Number(req.params.id);
  const parsed = z.object({ showOnHomepage: z.boolean() }).safeParse(req.body);
  if (!Number.isSafeInteger(id) || id < 1 || !parsed.success) {
    res.status(400).json({ error: 'Perubahan izin tampil promosi tidak valid.' });
    return;
  }
  try {
    const [result] = await pool.execute(
      'UPDATE promotions SET show_on_homepage = :showOnHomepage WHERE promotion_id = :id',
      { id, showOnHomepage: parsed.data.showOnHomepage },
    );
    if ((result as { affectedRows: number }).affectedRows === 0) {
      const promotions = await query<RowDataPacket[]>(
        'SELECT promotion_id FROM promotions WHERE promotion_id = :id LIMIT 1',
        { id },
      );
      if (!promotions.length) {
        res.status(404).json({ error: 'Promosi tidak ditemukan.' });
        return;
      }
    }
    res.json({
      message: parsed.data.showOnHomepage
        ? 'Promosi diizinkan tampil di halaman utama.'
        : 'Promosi disembunyikan dari halaman utama.',
      showOnHomepage: parsed.data.showOnHomepage,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
