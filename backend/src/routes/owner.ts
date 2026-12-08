import { Router } from 'express';
import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { deleteBusinessPhoto, businessPhotoUpload, saveBusinessPhoto } from '../business-photo.js';
import { pool, query } from '../db.js';
import { deleteImage } from '../image-upload.js';
import { catalogPhotoUpload, deleteCatalogPhoto, saveCatalogPhoto } from '../catalog-photo.js';
import { authenticate, allowRoles } from '../middleware.js';
import { ownerBusinessProfileSchema } from '../owner-profile-utils.js';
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

router.get('/business', async (req: AuthRequest, res, next) => {
  const ownerId = req.user?.userId;
  if (!ownerId) {
    res.status(401).json({ error: 'Sesi tidak valid.' });
    return;
  }
  try {
    const businesses = await query<RowDataPacket[]>(
      `SELECT u.umkm_id AS id, u.name, u.description, u.address, u.phone,
              u.opening_hours AS openingHours, u.price_min AS priceMin, u.price_max AS priceMax,
              u.photo AS photo,
              u.verification_status AS verificationStatus, c.name AS category, u.category_id AS categoryId,
              ST_Longitude(u.location) AS longitude,
              ST_Latitude(u.location) AS latitude
       FROM umkm u JOIN categories c ON c.category_id = u.category_id
       WHERE u.owner_id = :ownerId ORDER BY u.created_at DESC`,
      { ownerId },
    );
    res.json(businesses);
  } catch (error) {
    next(error);
  }
});

router.patch('/business/:id', async (req: AuthRequest, res, next) => {
  const umkmId = Number(req.params.id);
  const parsed = ownerBusinessProfileSchema.safeParse(req.body);
  if (!Number.isSafeInteger(umkmId) || umkmId < 1 || !parsed.success || !req.user) {
    res.status(400).json({ error: 'Periksa kembali data profil usaha dan koordinatnya.' });
    return;
  }

  try {
    const ownerId = req.user.userId;
    if (!await ownsBusiness(umkmId, ownerId)) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }

    const categories = await query<RowDataPacket[]>(
      'SELECT category_id FROM categories WHERE category_id = :categoryId LIMIT 1',
      { categoryId: parsed.data.categoryId },
    );
    if (!categories[0]) {
      res.status(400).json({ error: 'Kategori usaha tidak ditemukan.' });
      return;
    }

    const profile = parsed.data;
    await pool.execute(
      `UPDATE umkm
       SET category_id = :categoryId, name = :name, description = :description,
           address = :address, phone = :phone, opening_hours = :openingHours,
           price_min = :priceMin, price_max = :priceMax,
           location = ST_GeomFromText(
             CONCAT('POINT(', :longitude, ' ', :latitude, ')'),
             4326,
             'axis-order=long-lat'
           )
       WHERE umkm_id = :umkmId AND owner_id = :ownerId`,
      {
        ...profile,
        description: profile.description,
        umkmId,
        ownerId,
      },
    );

    const [business] = await query<RowDataPacket[]>(
      `SELECT u.umkm_id AS id, u.name, u.description, u.address, u.phone,
              u.opening_hours AS openingHours, u.price_min AS priceMin, u.price_max AS priceMax,
              u.photo, u.verification_status AS verificationStatus, c.name AS category,
              u.category_id AS categoryId, ST_Longitude(u.location) AS longitude,
              ST_Latitude(u.location) AS latitude
       FROM umkm u
       JOIN categories c ON c.category_id = u.category_id
       WHERE u.umkm_id = :umkmId AND u.owner_id = :ownerId
       LIMIT 1`,
      { umkmId, ownerId },
    );
    if (!business) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }

    res.json({ message: 'Profil usaha berhasil diperbarui.', business });
  } catch (error) {
    next(error);
  }
});

router.patch('/business/:id/profile-photo', businessPhotoUpload, async (req: AuthRequest, res, next) => {
  const umkmId = Number(req.params.id);
  const parsed = z.object({ removePhoto: z.enum(['true', 'false']).optional() }).safeParse(req.body);
  if (!Number.isSafeInteger(umkmId) || umkmId < 1 || !parsed.success || !req.user) {
    res.status(400).json({ error: 'Permintaan foto profil tidak valid.' });
    return;
  }
  const removePhoto = parsed.data.removePhoto === 'true';
  if ((!req.file && !removePhoto) || (req.file && removePhoto)) {
    res.status(400).json({ error: 'Pilih foto baru atau konfirmasi penghapusan foto yang ada.' });
    return;
  }

  try {
    const businesses = await query<RowDataPacket[]>(
      `SELECT photo FROM umkm WHERE umkm_id = :umkmId AND owner_id = :ownerId LIMIT 1`,
      { umkmId, ownerId: req.user.userId },
    );
    if (!businesses[0]) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }

    const previousPhoto = typeof businesses[0].photo === 'string' ? businesses[0].photo : null;
    const uploadedPhoto = req.file ? await saveBusinessPhoto(req.file) : null;
    const photo = uploadedPhoto ?? (removePhoto ? null : previousPhoto);
    try {
      await pool.execute(
        `UPDATE umkm SET photo = :photo
         WHERE umkm_id = :umkmId AND owner_id = :ownerId`,
        { photo, umkmId, ownerId: req.user.userId },
      );
    } catch (error) {
      if (uploadedPhoto) await deleteBusinessPhoto(uploadedPhoto);
      throw error;
    }
    if ((uploadedPhoto || removePhoto) && previousPhoto) await deleteBusinessPhoto(previousPhoto);
    res.json({ message: removePhoto ? 'Foto profil dihapus.' : 'Foto profil usaha diperbarui.', photo });
  } catch (error) {
    next(error);
  }
});

router.get('/business/:id/catalog', async (req: AuthRequest, res, next) => {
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
    const items = await query<RowDataPacket[]>(
      `SELECT item_id AS id, name, description, price, photo
       FROM catalog_items WHERE umkm_id = :umkmId ORDER BY item_id`,
      { umkmId },
    );
    res.json(items);
  } catch (error) {
    next(error);
  }
});

router.get('/business/:id/promotions', async (req: AuthRequest, res, next) => {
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
    const promotions = await query<RowDataPacket[]>(
      `SELECT promotion_id AS id, title, description, promotion_type AS promotionType, image,
              start_date AS startDate, end_date AS endDate
       FROM promotions WHERE umkm_id = :umkmId ORDER BY start_date DESC`,
      { umkmId },
    );
    res.json(promotions);
  } catch (error) {
    next(error);
  }
});

router.get('/customers', async (req: AuthRequest, res, next) => {
  const ownerId = req.user?.userId;
  if (!ownerId) {
    res.status(401).json({ error: 'Sesi tidak valid.' });
    return;
  }
  try {
    const customers = await query<RowDataPacket[]>(
      `SELECT DISTINCT u.user_id AS id, u.name, u.email, u.phone,
              COUNT(s.sale_id) AS orderCount, COALESCE(SUM(s.total), 0) AS spend
       FROM sales s JOIN users u ON u.user_id = s.customer_id
       JOIN umkm m ON m.umkm_id = s.umkm_id
       WHERE m.owner_id = :ownerId
       GROUP BY u.user_id ORDER BY orderCount DESC LIMIT 200`,
      { ownerId },
    );
    res.json(customers);
  } catch (error) {
    next(error);
  }
});

router.post('/business', businessPhotoUpload, async (req: AuthRequest, res, next) => {
  const formNumber = (schema: z.ZodNumber) => z.preprocess(
    (value) => typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
    schema,
  );
  const parsed = z.object({
    categoryId: formNumber(z.number().int().positive()),
    campusId: z.preprocess(
      (value) => value === '' ? undefined : typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
      z.number().int().positive().nullable().optional(),
    ),
    name: z.string().trim().min(2).max(120),
    description: z.string().max(5000).optional(),
    address: z.string().trim().min(3).max(255),
    phone: z.string().trim().max(20).default(''),
    openingHours: z.string().trim().max(120).default(''),
    priceMin: formNumber(z.number().int().nonnegative()).default(0),
    priceMax: formNumber(z.number().int().nonnegative()).default(0),
    longitude: formNumber(z.number().min(-180).max(180)),
    latitude: formNumber(z.number().min(-90).max(90)),
  }).safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Periksa kembali data usaha dan koordinatnya.' });
    return;
  }
  try {
    const data = parsed.data;
    const photo = req.file ? await saveBusinessPhoto(req.file) : null;
    try {
      const [result] = await pool.execute(
        `INSERT INTO umkm
          (owner_id, category_id, campus_id, name, description, address, phone, opening_hours,
           price_min, price_max, location, photo, verification_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 ST_GeomFromText(CONCAT('POINT(', ?, ' ', ?, ')'), 4326, 'axis-order=long-lat'), ?, 'pending')`,
        [req.user.userId, data.categoryId, data.campusId ?? null, data.name, data.description ?? null,
          data.address, data.phone, data.openingHours, data.priceMin, data.priceMax,
          data.longitude, data.latitude, photo],
      );
      res.status(201).json({ id: (result as { insertId: number }).insertId, photo, message: 'Usaha dikirim untuk verifikasi admin.' });
    } catch (error) {
      if (photo) await deleteBusinessPhoto(photo);
      throw error;
    }
  } catch (error) {
    next(error);
  }
});

router.post('/business/:id/catalog', catalogPhotoUpload, async (req: AuthRequest, res, next) => {
  const umkmId = Number(req.params.id);
  const parsed = z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(255).optional(),
    price: z.preprocess(
      (value) => typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
      z.number().int().nonnegative(),
    ),
  }).safeParse(req.body);
  if (!Number.isInteger(umkmId) || !parsed.success || !req.user) {
    res.status(400).json({ error: 'Data produk tidak valid.' });
    return;
  }
  try {
    if (!(await ownsBusiness(umkmId, req.user.userId))) {
      res.status(404).json({ error: 'Usaha tidak ditemukan.' });
      return;
    }
    const photo = req.file ? await saveCatalogPhoto(req.file) : null;
    try {
      const [result] = await pool.execute(
        `INSERT INTO catalog_items (umkm_id, name, description, price, photo) VALUES (?, ?, ?, ?, ?)`,
        [umkmId, parsed.data.name, parsed.data.description ?? null, parsed.data.price, photo],
      );
      res.status(201).json({ id: (result as { insertId: number }).insertId, photo });
    } catch (error) {
      if (photo) await deleteCatalogPhoto(photo);
      throw error;
    }
  } catch (error) {
    next(error);
  }
});

router.patch('/catalog/:itemId', catalogPhotoUpload, async (req: AuthRequest, res, next) => {
  const itemId = Number(req.params.itemId);
  const parsed = z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(255).optional(),
    price: z.preprocess(
      (value) => typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
      z.number().int().nonnegative(),
    ),
  }).safeParse(req.body);
  if (!Number.isInteger(itemId) || !parsed.success || !req.user) {
    res.status(400).json({ error: 'Data produk tidak valid.' });
    return;
  }
  try {
    const items = await query<RowDataPacket[]>(
      `SELECT i.photo FROM catalog_items i JOIN umkm u ON u.umkm_id = i.umkm_id
       WHERE i.item_id = :itemId AND u.owner_id = :ownerId`,
      { itemId, ownerId: req.user.userId },
    );
    if (!items[0]) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }

    const previousPhoto = typeof items[0].photo === 'string' ? items[0].photo : null;
    const uploadedPhoto = req.file ? await saveCatalogPhoto(req.file) : null;
    const photo = uploadedPhoto ?? previousPhoto;
    try {
      await pool.execute(
        `UPDATE catalog_items i JOIN umkm u ON u.umkm_id = i.umkm_id
         SET i.name = :name, i.description = :description, i.price = :price, i.photo = :photo
         WHERE i.item_id = :itemId AND u.owner_id = :ownerId`,
        {
          ...parsed.data,
          itemId,
          ownerId: req.user.userId,
          description: parsed.data.description ?? null,
          photo,
        },
      );
    } catch (error) {
      if (uploadedPhoto) await deleteCatalogPhoto(uploadedPhoto);
      throw error;
    }
    if (uploadedPhoto && previousPhoto) await deleteCatalogPhoto(previousPhoto);
    res.json({ message: 'Produk diperbarui.', photo });
  } catch (error) {
    next(error);
  }
});

router.delete('/catalog/:itemId', async (req: AuthRequest, res, next) => {
  const itemId = Number(req.params.itemId);
  if (!Number.isInteger(itemId) || !req.user) {
    res.status(400).json({ error: 'ID produk tidak valid.' });
    return;
  }
  try {
    const items = await query<RowDataPacket[]>(
      `SELECT i.photo FROM catalog_items i JOIN umkm u ON u.umkm_id = i.umkm_id
       WHERE i.item_id = :itemId AND u.owner_id = :ownerId`,
      { itemId, ownerId: req.user.userId },
    );
    if (!items[0]) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }
    const [result] = await pool.execute(
      `DELETE i FROM catalog_items i JOIN umkm u ON u.umkm_id = i.umkm_id
       WHERE i.item_id = :itemId AND u.owner_id = :ownerId`,
      { itemId, ownerId: req.user.userId },
    );
    if ((result as { affectedRows: number }).affectedRows === 0) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }
    if (typeof items[0].photo === 'string') await deleteCatalogPhoto(items[0].photo);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.delete('/promotions/:promotionId', async (req: AuthRequest, res, next) => {
  const promotionId = Number(req.params.promotionId);
  if (!Number.isInteger(promotionId) || !req.user) {
    res.status(400).json({ error: 'ID promosi tidak valid.' });
    return;
  }
  try {
    const promotions = await query<RowDataPacket[]>(
      `SELECT p.image FROM promotions p
       JOIN umkm u ON u.umkm_id = p.umkm_id
       WHERE p.promotion_id = :promotionId AND u.owner_id = :ownerId`,
      { promotionId, ownerId: req.user.userId },
    );
    if (!promotions[0]) {
      res.status(404).json({ error: 'Promosi tidak ditemukan.' });
      return;
    }
    const [result] = await pool.execute(
      `DELETE p FROM promotions p JOIN umkm u ON u.umkm_id = p.umkm_id
       WHERE p.promotion_id = :promotionId AND u.owner_id = :ownerId`,
      { promotionId, ownerId: req.user.userId },
    );
    if ((result as { affectedRows: number }).affectedRows === 0) {
      res.status(404).json({ error: 'Promosi tidak ditemukan.' });
      return;
    }
    if (typeof promotions[0].image === 'string') await deleteImage(promotions[0].image, 'promotions');
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
