import { Router } from 'express';
import type { RowDataPacket } from 'mysql2';
import { query } from '../db.js';
import { authenticate } from '../middleware.js';
import type { AuthRequest } from '../types.js';

const router = Router();
router.use(authenticate);

router.get('/overview', async (req: AuthRequest, res, next) => {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ error: 'Sesi tidak valid.' });
    return;
  }
  try {
    if (req.user?.role === 'admin') {
      const [counts] = await query<RowDataPacket[]>(
        `SELECT
           (SELECT COUNT(*) FROM users) AS users,
           (SELECT COUNT(*) FROM umkm WHERE is_hidden = 0) AS businesses,
           (SELECT COUNT(*) FROM umkm WHERE verification_status = 'pending') AS pendingBusinesses,
           (SELECT COUNT(*) FROM sales) AS sales,
           (SELECT COALESCE(SUM(total), 0) FROM sales WHERE payment_status = 'paid') AS revenue`,
      );
      res.json(counts);
      return;
    }
    if (req.user?.role === 'owner') {
      const [stats] = await query<RowDataPacket[]>(
        `SELECT
           COUNT(DISTINCT u.umkm_id) AS businesses,
           COALESCE(SUM(CASE WHEN s.payment_status = 'paid' THEN s.total ELSE 0 END), 0) AS revenue,
           COUNT(DISTINCT s.sale_id) AS sales,
           COUNT(DISTINCT CASE WHEN s.status IN ('pending', 'confirmed', 'preparing') THEN s.sale_id END) AS activeOrders,
           COALESCE(SUM(u.views), 0) AS views
         FROM umkm u LEFT JOIN sales s ON s.umkm_id = u.umkm_id
         WHERE u.owner_id = :userId`,
        { userId },
      );
      const [businesses] = await query<RowDataPacket[]>(
        `SELECT u.umkm_id AS id, u.name, u.verification_status AS verificationStatus,
                u.price_min AS priceMin, u.price_max AS priceMax, c.name AS category
         FROM umkm u JOIN categories c ON c.category_id = u.category_id
         WHERE u.owner_id = :userId ORDER BY u.created_at DESC`,
        { userId },
      );
      res.json({ ...stats, businesses });
      return;
    }

    const [counts] = await query<RowDataPacket[]>(
      `SELECT COUNT(*) AS orderCount,
              COALESCE(SUM(CASE WHEN status IN ('pending', 'confirmed', 'preparing', 'ready')
                                THEN 1 ELSE 0 END), 0) AS activeOrders
       FROM sales WHERE customer_id = :userId`,
      { userId },
    );
    const orders = await query<RowDataPacket[]>(
      `SELECT s.sale_id AS id, s.sale_code AS code, s.status, s.total, s.created_at AS createdAt,
              u.name AS businessName
       FROM sales s JOIN umkm u ON u.umkm_id = s.umkm_id
       WHERE s.customer_id = :userId ORDER BY s.created_at DESC LIMIT 5`,
      { userId },
    );
    res.json({ ...counts, orders });
  } catch (error) {
    next(error);
  }
});

export default router;
