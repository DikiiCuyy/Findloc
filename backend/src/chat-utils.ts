import { z } from 'zod';

export const chatMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const chatConversationSchema = z.object({
  umkmId: z.number().int().positive(),
});
