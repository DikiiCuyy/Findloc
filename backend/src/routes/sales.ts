import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { pool, query, withTransaction } from '../db.js';
import { authenticate, allowRoles } from '../middleware.js';
import { calculateSaleLines, type PricedItem } from '../sales-utils.js';
import type { AuthRequest } from '../types.js';

const router = Router();
router.use(authenticate);

const createSaleSchema = z.object({
  umkmId: z.number().int().positive(),
  channel: z.enum(['online', 'pos']),
  paymentMethod: z.enum(['cash', 'qris']),
  customerId: z.number().int().positive().nullable().optional(),
  notes: z.string().trim().max(500).optional(),
  items: z.array(z.object({
    itemId: z.number().int().positive(),
    quantity: z.number().int().positive().max(999),
  })).min(1).max(50),
});

router.post('/', async (req: AuthRequest, res, next) => {
  const parsed = createSaleSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Data transaksi tidak valid.' });
    return;
  }
  const { umkmId, channel, paymentMethod, items, notes } = parsed.data;
  const isPos = channel === 'pos';
  if ((isPos && req.user.role !== 'owner') || (!isPos && req.user.role !== 'user')) {
    res.status(403).json({ error: 'Jenis transaksi tidak sesuai dengan akun Anda.' });
    return;
  }

  try {
    const result = await withTransaction(async (connection) => {
      const [businessRows] = await connection.execute<RowDataPacket[]>(
        'SELECT owner_id, verification_status FROM umkm WHERE umkm_id = ? FOR UPDATE',
        [umkmId],
      );
      const business = businessRows[0] as { owner_id: number; verification_status: string } | undefined;
      if (!business || business.verification_status !== 'verified') {
        throw Object.assign(new Error('Usaha belum tersedia untuk transaksi.'), { statusCode: 404 });
      }
      if (isPos && business.owner_id !== req.user?.userId) {
        throw Object.assign(new Error('Anda tidak dapat membuat transaksi untuk usaha ini.'), { statusCode: 403 });
      }

      const ids = [...new Set(items.map((item) => item.itemId))];
      const placeholders = ids.map(() => '?').join(',');
      const [productRows] = await connection.execute<RowDataPacket[]>(
        `SELECT item_id, name, price FROM catalog_items
         WHERE umkm_id = ? AND item_id IN (${placeholders}) FOR UPDATE`,
        [umkmId, ...ids],
      );
      const products = productRows as Array<{ item_id: number; name: string; price: number }>;
      if (products.length !== ids.length) {
        throw Object.assign(new Error('Satu atau lebih produk tidak tersedia.'), { statusCode: 400 });
      }
      const itemById = new Map(products.map((product) => [product.item_id, product]));
      const pricedItems: PricedItem[] = items.map(({ itemId, quantity }) => {
        const product = itemById.get(itemId);
        if (!product) throw Object.assign(new Error('Produk tidak ditemukan.'), { statusCode: 400 });
        return { itemId, name: product.name, price: product.price, quantity };
      });
      const { subtotal, lines } = calculateSaleLines(pricedItems);
      let customerId: number | null = null;
      let cashierId: number | null = null;
      if (isPos) {
        cashierId = req.user?.userId ?? null;
        const requestedCustomerId = parsed.data.customerId ?? null;
        if (requestedCustomerId) {
          const [customers] = await connection.execute<RowDataPacket[]>(
            'SELECT user_id FROM users WHERE user_id = ? AND role = \'user\'',
            [requestedCustomerId],
          );
          if (customers.length === 0) {
            throw Object.assign(new Error('Data pelanggan tidak ditemukan.'), { statusCode: 400 });
          }
          customerId = requestedCustomerId;
        }
      } else {
        customerId = req.user?.userId ?? null;
      }
      const saleCode = `FND-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}`;
      const initialStatus = isPos ? 'completed' : 'pending';
      const paymentStatus = isPos ? 'paid' : 'unpaid';
      const [insertSale] = await connection.execute(
        `INSERT INTO sales
          (sale_code, umkm_id, customer_id, cashier_id, channel, status, payment_method,
           payment_status, subtotal, discount, total, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [saleCode, umkmId, customerId, cashierId, channel, initialStatus, paymentMethod,
          paymentStatus, subtotal, subtotal, notes ?? null],
      );
      const saleId = (insertSale as { insertId: number }).insertId;
      for (const line of lines) {
        await connection.execute(
          `INSERT INTO sale_items (sale_id, item_id, item_name, quantity, unit_price, line_total)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [saleId, line.itemId, line.name, line.quantity, line.price, line.lineTotal],
        );
      }
      return { saleId, saleCode, subtotal, total: subtotal, status: initialStatus, paymentStatus };
    });
    res.status(201).json(result);
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) {
      const status = Number(error.statusCode);
      res.status(status).json({ error: error instanceof Error ? error.message : 'Transaksi gagal.' });
      return;
    }
    next(error);
  }
});

router.get('/mine', allowRoles('user'), async (req: AuthRequest, res, next) => {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ error: 'Sesi tidak valid.' });
    return;
  }
  try {
    const sales = await query<RowDataPacket[]>(
      `SELECT s.sale_id AS id, s.sale_code AS code, s.channel, s.status,
              s.payment_method AS paymentMethod, s.payment_status AS paymentStatus,
              s.total, s.created_at AS createdAt, u.name AS businessName
       FROM sales s JOIN umkm u ON u.umkm_id = s.umkm_id
       WHERE s.customer_id = :userId ORDER BY s.created_at DESC LIMIT 100`,
      { userId },
    );
    res.json(sales);
  } catch (error) {
    next(error);
  }
});

router.get('/owner', allowRoles('owner'), async (req: AuthRequest, res, next) => {
  const ownerId = req.user?.userId;
  if (!ownerId) {
    res.status(401).json({ error: 'Sesi tidak valid.' });
    return;
  }
  try {
    const sales = await query<RowDataPacket[]>(
      `SELECT s.sale_id AS id, s.sale_code AS code, s.channel, s.status,
              s.payment_method AS paymentMethod, s.payment_status AS paymentStatus,
              s.total, s.created_at AS createdAt, u.name AS businessName,
              customer.name AS customerName,
              JSON_ARRAYAGG(JSON_OBJECT('name', si.item_name, 'quantity', si.quantity,
                                        'unitPrice', si.unit_price, 'lineTotal', si.line_total)) AS items
       FROM sales s JOIN umkm u ON u.umkm_id = s.umkm_id
       LEFT JOIN users customer ON customer.user_id = s.customer_id
       JOIN sale_items si ON si.sale_id = s.sale_id
       WHERE u.owner_id = :ownerId
       GROUP BY s.sale_id ORDER BY s.created_at DESC LIMIT 100`,
      { ownerId },
    );
    res.json(sales);
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/status', allowRoles('owner', 'admin'), async (req: AuthRequest, res, next) => {
  const saleId = Number(req.params.id);
  const parsed = z.object({
    status: z.enum(['confirmed', 'preparing', 'ready', 'completed', 'cancelled']),
  }).safeParse(req.body);
  if (!Number.isInteger(saleId) || saleId < 1 || !parsed.success || !req.user) {
    res.status(400).json({ error: 'Status transaksi tidak valid.' });
    return;
  }
  try {
    const conditions = req.user.role === 'admin'
      ? 's.sale_id = :saleId'
      : 's.sale_id = :saleId AND u.owner_id = :ownerId';
    const [result] = await pool.execute(
      `UPDATE sales s JOIN umkm u ON u.umkm_id = s.umkm_id
       SET s.status = :status,
           s.payment_status = CASE WHEN :status = 'completed' AND s.payment_method = 'cash'
                                   THEN 'paid' ELSE s.payment_status END
       WHERE ${conditions}`,
      { saleId, status: parsed.data.status, ownerId: req.user.userId },
    );
    if ((result as { affectedRows: number }).affectedRows === 0) {
      res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
      return;
    }
    res.json({ message: 'Status transaksi diperbarui.' });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/payment', allowRoles('owner', 'admin'), async (req: AuthRequest, res, next) => {
  const saleId = Number(req.params.id);
  const parsed = z.object({ paymentStatus: z.enum(['paid', 'refunded']) }).safeParse(req.body);
  if (!Number.isInteger(saleId) || saleId < 1 || !parsed.success || !req.user) {
    res.status(400).json({ error: 'Status pembayaran tidak valid.' });
    return;
  }
  try {
    const conditions = req.user.role === 'admin'
      ? 's.sale_id = :saleId'
      : 's.sale_id = :saleId AND u.owner_id = :ownerId';
    const [result] = await pool.execute(
      `UPDATE sales s JOIN umkm u ON u.umkm_id = s.umkm_id
       SET s.payment_status = :paymentStatus
       WHERE ${conditions}`,
      { saleId, paymentStatus: parsed.data.paymentStatus, ownerId: req.user.userId },
    );
    if ((result as { affectedRows: number }).affectedRows === 0) {
      res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
      return;
    }
    res.json({ message: 'Status pembayaran diperbarui.' });
  } catch (error) {
    next(error);
  }
});

export default router;
