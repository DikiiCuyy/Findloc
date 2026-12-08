import { Router } from 'express';
import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { pool, query } from '../db.js';
import { authenticate, allowRoles } from '../middleware.js';
import type { AuthRequest } from '../types.js';

const router = Router();

router.get('/categories', async (_req, res, next) => {
  try {
    const categories = await query<RowDataPacket[]>(
      'SELECT category_id AS id, name, slug, icon, color FROM categories ORDER BY category_id',
    );
    res.json(categories);
  } catch (error) {
    next(error);
  }
});

router.get('/umkm', async (req, res, next) => {
  const categoryId = req.query.categoryId ? Number(req.query.categoryId) : undefined;
  const latitude = req.query.latitude ? Number(req.query.latitude) : undefined;
  const longitude = req.query.longitude ? Number(req.query.longitude) : undefined;
  const radiusKm = req.query.radiusKm ? Number(req.query.radiusKm) : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  if (
    (categoryId !== undefined && (!Number.isInteger(categoryId) || categoryId < 1)) ||
    (latitude !== undefined && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
    (longitude !== undefined && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) ||
    (radiusKm !== undefined && (!Number.isFinite(radiusKm) || radiusKm < 0.1 || radiusKm > 100))
  ) {
    res.status(400).json({ error: 'Filter kategori atau koordinat tidak valid.' });
    return;
  }

  try {
    const filters = ['u.verification_status = \'verified\'', 'u.is_hidden = 0'];
    const params: Record<string, string | number | boolean | Date | null> = {};
    if (search) {
      filters.push('(u.name LIKE :search OR u.description LIKE :search OR u.address LIKE :search)');
      params.search = `%${search.slice(0, 100)}%`;
    }
    if (categoryId) {
      filters.push('u.category_id = :categoryId');
      params.categoryId = categoryId;
    }
    const hasOrigin = latitude !== undefined && longitude !== undefined;
    const distance = hasOrigin
      ? `ST_Distance_Sphere(
          u.location,
          ST_GeomFromText(CONCAT('POINT(', :longitude, ' ', :latitude, ')'), 4326, 'axis-order=long-lat')
        ) / 1000`
      : 'NULL';
    if (hasOrigin) {
      params.latitude = latitude;
      params.longitude = longitude;
    }
    if (radiusKm && hasOrigin) {
      filters.push(`${distance} <= :radiusKm`);
      params.radiusKm = radiusKm;
    }
    const businesses = await query<RowDataPacket[]>(
      `SELECT u.umkm_id AS id, u.name, u.description, u.address, u.phone,
              u.opening_hours AS openingHours, u.price_min AS priceMin, u.price_max AS priceMax,
              u.photo, u.verification_status AS verificationStatus, u.is_premium AS isPremium,
              ST_Longitude(u.location) AS longitude,
              ST_Latitude(u.location) AS latitude,
              c.name AS category, c.icon AS categoryIcon, c.color AS categoryColor,
              COALESCE(AVG(r.rating), 0) AS rating, COUNT(DISTINCT r.review_id) AS reviewCount,
              ${distance} AS distanceKm,
              EXISTS (
                SELECT 1 FROM promotions p
                WHERE p.umkm_id = u.umkm_id
                  AND CURRENT_DATE BETWEEN p.start_date AND p.end_date
                  AND (p.premium_payment_id IS NULL OR EXISTS (
                    SELECT 1 FROM premium_payments pp
                    WHERE pp.payment_id = p.premium_payment_id AND pp.status = 'approved'
                      AND pp.starts_at <= UTC_TIMESTAMP() AND pp.expires_at > UTC_TIMESTAMP()
                  ))
              ) AS hasPromotion
       FROM umkm u
       JOIN categories c ON c.category_id = u.category_id
       LEFT JOIN reviews r ON r.umkm_id = u.umkm_id
       WHERE ${filters.join(' AND ')}
       GROUP BY u.umkm_id
       ORDER BY u.is_premium DESC, distanceKm IS NULL, distanceKm, u.created_at DESC
       LIMIT 100`,
      params,
    );
    res.json(businesses);
  } catch (error) {
    next(error);
  }
});

router.get('/umkm/:id', async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'ID usaha tidak valid.' });
    return;
  }
  try {
    const [business] = await query<RowDataPacket[]>(
      `SELECT u.umkm_id AS id, u.name, u.description, u.address, u.phone,
              u.opening_hours AS openingHours, u.price_min AS priceMin, u.price_max AS priceMax,
              u.photo, u.source_url AS sourceUrl, u.is_premium AS isPremium, u.campus_id AS campusId,
              ST_Longitude(u.location) AS longitude,
              ST_Latitude(u.location) AS latitude,
              c.name AS category, c.icon AS categoryIcon, c.color AS categoryColor,
              COALESCE(AVG(r.rating), 0) AS rating, COUNT(DISTINCT r.review_id) AS reviewCount
       FROM umkm u
       JOIN categories c ON c.category_id = u.category_id
       LEFT JOIN reviews r ON r.umkm_id = u.umkm_id
       WHERE u.umkm_id = :id AND u.verification_status = 'verified' AND u.is_hidden = 0
       GROUP BY u.umkm_id`,
      { id },
    );
    if (!business) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }
    const [items, reviews, promotions] = await Promise.all([
      query<RowDataPacket[]>(
        `SELECT item_id AS id, name, description, price, photo
         FROM catalog_items WHERE umkm_id = :id ORDER BY item_id`,
        { id },
      ),
      query<RowDataPacket[]>(
        `SELECT r.review_id AS id, r.rating, r.comment, r.created_at AS createdAt, u.name AS customerName
         FROM reviews r JOIN users u ON u.user_id = r.user_id
         WHERE r.umkm_id = :id ORDER BY r.created_at DESC LIMIT 10`,
        { id },
      ),
      query<RowDataPacket[]>(
        `SELECT promotion_id AS id, title, description, promotion_type AS promotionType, image,
                start_date AS startDate, end_date AS endDate
         FROM promotions p WHERE umkm_id = :id AND CURRENT_DATE BETWEEN start_date AND end_date
           AND (p.premium_payment_id IS NULL OR EXISTS (
             SELECT 1 FROM premium_payments pp
             WHERE pp.payment_id = p.premium_payment_id AND pp.status = 'approved'
               AND pp.starts_at <= UTC_TIMESTAMP() AND pp.expires_at > UTC_TIMESTAMP()
           ))
         ORDER BY start_date`,
        { id },
      ),
    ]);
    await pool.execute(
      'UPDATE umkm SET views = views + 1 WHERE umkm_id = :id',
      { id },
    );
    res.json({ ...business, items, reviews, promotions });
  } catch (error) {
    next(error);
  }
});

router.get('/promotions', async (_req, res, next) => {
  try {
    const promotions = await query<RowDataPacket[]>(
      `SELECT p.promotion_id AS id, p.title, p.description, p.promotion_type AS promotionType,
              p.image, p.start_date AS startDate,
              p.end_date AS endDate, p.is_sponsored AS isSponsored,
              u.umkm_id AS umkmId, u.name AS businessName, u.photo AS businessPhoto,
              c.name AS category, c.icon AS categoryIcon
       FROM promotions p
       JOIN umkm u ON u.umkm_id = p.umkm_id
       JOIN categories c ON c.category_id = u.category_id
       WHERE p.show_on_homepage = 1
         AND CURRENT_DATE BETWEEN p.start_date AND p.end_date
         AND (p.premium_payment_id IS NULL OR EXISTS (
           SELECT 1 FROM premium_payments pp
           WHERE pp.payment_id = p.premium_payment_id AND pp.status = 'approved'
             AND pp.starts_at <= UTC_TIMESTAMP() AND pp.expires_at > UTC_TIMESTAMP()
         ))
         AND u.verification_status = 'verified' AND u.is_hidden = 0
       ORDER BY p.is_sponsored DESC, p.end_date
       LIMIT 3`,
    );
    res.json(promotions);
  } catch (error) {
    next(error);
  }
});

router.post('/umkm/:id/reviews', authenticate, allowRoles('user'), async (req: AuthRequest, res, next) => {
  const id = Number(req.params.id);
  const parsed = z.object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(2000).optional(),
  }).safeParse(req.body);
  if (!Number.isInteger(id) || id < 1 || !parsed.success || !req.user) {
    res.status(400).json({ error: 'Ulasan tidak valid.' });
    return;
  }
  try {
    await query<RowDataPacket[]>(
      `INSERT INTO reviews (umkm_id, user_id, rating, comment)
       VALUES (:umkmId, :userId, :rating, :comment)`,
      { umkmId: id, userId: req.user.userId, rating: parsed.data.rating, comment: parsed.data.comment ?? null },
    );
    res.status(201).json({ message: 'Ulasan berhasil dikirim.' });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ error: 'Anda sudah memberikan ulasan untuk usaha ini.' });
      return;
    }
    next(error);
  }
});

export default router;
