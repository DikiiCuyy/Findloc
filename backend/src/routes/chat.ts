import { Router } from 'express';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool, query } from '../db.js';
import { authenticate, allowRoles } from '../middleware.js';
import { chatConversationSchema, chatMessageSchema } from '../chat-utils.js';
import type { AuthRequest } from '../types.js';

const router = Router();
router.use(authenticate, allowRoles('user', 'owner'));

async function canAccessConversation(conversationId: number, userId: number, role: 'user' | 'owner'): Promise<boolean> {
  const rows = await query<RowDataPacket[]>(
    `SELECT c.conversation_id
     FROM chat_conversations c
     JOIN umkm u ON u.umkm_id = c.umkm_id
     WHERE c.conversation_id = :conversationId
       AND ((:role = 'user' AND c.customer_id = :userId)
         OR (:role = 'owner' AND u.owner_id = :userId))
     LIMIT 1`,
    { conversationId, userId, role },
  );
  return rows.length > 0;
}

router.get('/conversations', async (req: AuthRequest, res, next) => {
  const userId = req.user?.userId;
  const role = req.user?.role;
  if (!userId || (role !== 'user' && role !== 'owner')) {
    res.status(403).json({ error: 'Akun ini tidak dapat membuka pesan.' });
    return;
  }

  try {
    const conversations = await query<RowDataPacket[]>(
      `SELECT c.conversation_id AS id, c.umkm_id AS umkmId,
              u.name AS businessName, u.photo AS businessPhoto,
              customer.name AS customerName,
              (SELECT m.body FROM chat_messages m
               WHERE m.conversation_id = c.conversation_id
               ORDER BY m.message_id DESC LIMIT 1) AS lastMessage,
              c.last_message_at AS lastMessageAt,
              (SELECT COUNT(*) FROM chat_messages unread
               WHERE unread.conversation_id = c.conversation_id
                 AND unread.sender_id <> :unreadUserId AND unread.read_at IS NULL) AS unreadCount
       FROM chat_conversations c
       JOIN umkm u ON u.umkm_id = c.umkm_id
       JOIN users customer ON customer.user_id = c.customer_id
       WHERE (:role = 'user' AND c.customer_id = :customerId)
          OR (:role = 'owner' AND u.owner_id = :ownerId)
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC, c.conversation_id DESC`,
      { unreadUserId: userId, role, customerId: userId, ownerId: userId },
    );
    res.json(conversations);
  } catch (error) {
    next(error);
  }
});

router.post('/conversations', allowRoles('user'), async (req: AuthRequest, res, next) => {
  const parsed = chatConversationSchema.safeParse(req.body);
  const userId = req.user?.userId;
  if (!parsed.success || !userId) {
    res.status(400).json({ error: 'Usaha untuk memulai percakapan tidak valid.' });
    return;
  }

  try {
    const businesses = await query<RowDataPacket[]>(
      `SELECT umkm_id FROM umkm
       WHERE umkm_id = :umkmId AND verification_status = 'verified' AND is_hidden = 0
       LIMIT 1`,
      { umkmId: parsed.data.umkmId },
    );
    if (!businesses.length) {
      res.status(404).json({ error: 'Usaha tidak ditemukan atau belum tersedia.' });
      return;
    }

    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO chat_conversations (umkm_id, customer_id)
       VALUES (:umkmId, :customerId)
       ON DUPLICATE KEY UPDATE conversation_id = LAST_INSERT_ID(conversation_id)`,
      { umkmId: parsed.data.umkmId, customerId: userId },
    );
    res.status(200).json({ id: result.insertId });
  } catch (error) {
    next(error);
  }
});

router.get('/conversations/:id/messages', async (req: AuthRequest, res, next) => {
  const conversationId = Number(req.params.id);
  const userId = req.user?.userId;
  const role = req.user?.role;
  if (!Number.isSafeInteger(conversationId) || conversationId < 1 || !userId || (role !== 'user' && role !== 'owner')) {
    res.status(400).json({ error: 'Percakapan tidak valid.' });
    return;
  }

  try {
    if (!(await canAccessConversation(conversationId, userId, role))) {
      res.status(404).json({ error: 'Percakapan tidak ditemukan.' });
      return;
    }
    const messages = await query<RowDataPacket[]>(
      `SELECT message_id AS id, sender_id AS senderId, body, read_at AS readAt, created_at AS createdAt
       FROM chat_messages
       WHERE conversation_id = :conversationId
       ORDER BY message_id DESC LIMIT 100`,
      { conversationId },
    );
    res.json(messages.reverse());
  } catch (error) {
    next(error);
  }
});

router.post('/conversations/:id/messages', async (req: AuthRequest, res, next) => {
  const conversationId = Number(req.params.id);
  const parsed = chatMessageSchema.safeParse(req.body);
  const userId = req.user?.userId;
  const role = req.user?.role;
  if (!Number.isSafeInteger(conversationId) || conversationId < 1 || !parsed.success || !userId || (role !== 'user' && role !== 'owner')) {
    res.status(400).json({ error: 'Pesan tidak valid. Maksimal 2.000 karakter.' });
    return;
  }

  try {
    if (!(await canAccessConversation(conversationId, userId, role))) {
      res.status(404).json({ error: 'Percakapan tidak ditemukan.' });
      return;
    }
    const connection = await pool.getConnection();
    let messageId: number;
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO chat_messages (conversation_id, sender_id, body)
         VALUES (?, ?, ?)`,
        [conversationId, userId, parsed.data.body],
      );
      messageId = result.insertId;
      await connection.execute(
        `UPDATE chat_conversations SET last_message_at = UTC_TIMESTAMP()
         WHERE conversation_id = ?`,
        [conversationId],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    const rows = await query<RowDataPacket[]>(
      `SELECT message_id AS id, sender_id AS senderId, body, read_at AS readAt, created_at AS createdAt
       FROM chat_messages WHERE message_id = :messageId`,
      { messageId },
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.patch('/conversations/:id/read', async (req: AuthRequest, res, next) => {
  const conversationId = Number(req.params.id);
  const userId = req.user?.userId;
  const role = req.user?.role;
  if (!Number.isSafeInteger(conversationId) || conversationId < 1 || !userId || (role !== 'user' && role !== 'owner')) {
    res.status(400).json({ error: 'Percakapan tidak valid.' });
    return;
  }

  try {
    if (!(await canAccessConversation(conversationId, userId, role))) {
      res.status(404).json({ error: 'Percakapan tidak ditemukan.' });
      return;
    }
    await pool.execute(
      `UPDATE chat_messages SET read_at = UTC_TIMESTAMP()
       WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL`,
      [conversationId, userId],
    );
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
