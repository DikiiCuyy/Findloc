import assert from 'node:assert/strict';
import test from 'node:test';
import { chatConversationSchema, chatMessageSchema } from '../chat-utils.js';

test('trims valid text messages and rejects empty or oversized content', () => {
  assert.deepEqual(chatMessageSchema.parse({ body: '  Halo, apakah masih buka?  ' }), {
    body: 'Halo, apakah masih buka?',
  });
  assert.equal(chatMessageSchema.safeParse({ body: '   ' }).success, false);
  assert.equal(chatMessageSchema.safeParse({ body: 'x'.repeat(2001) }).success, false);
});

test('accepts only positive integer business identifiers when opening a chat', () => {
  assert.deepEqual(chatConversationSchema.parse({ umkmId: 7 }), { umkmId: 7 });
  assert.equal(chatConversationSchema.safeParse({ umkmId: 0 }).success, false);
  assert.equal(chatConversationSchema.safeParse({ umkmId: 7.5 }).success, false);
});
