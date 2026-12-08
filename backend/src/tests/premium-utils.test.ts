import assert from 'node:assert/strict';
import test from 'node:test';
import { addUtcMonths, promotionEntitlementError } from '../premium-utils.js';

test('premium periods clamp month-end dates instead of overflowing into the next month', () => {
  assert.equal(addUtcMonths(new Date('2024-01-31T12:00:00.000Z'), 1).toISOString(), '2024-02-29T12:00:00.000Z');
  assert.equal(addUtcMonths(new Date('2025-01-31T12:00:00.000Z'), 1).toISOString(), '2025-02-28T12:00:00.000Z');
  assert.equal(addUtcMonths(new Date('2025-02-28T12:00:00.000Z'), 3).toISOString(), '2025-05-28T12:00:00.000Z');
});

test('Epic allows only one post and no image while Mythic allows multiple posts and image uploads', () => {
  assert.equal(promotionEntitlementError('1_month', 0, false), null);
  assert.match(promotionEntitlementError('1_month', 1, false) ?? '', /satu posting promosi/);
  assert.match(promotionEntitlementError('1_month', 0, true) ?? '', /hanya tersedia untuk paket Mythic/);
  assert.equal(promotionEntitlementError('3_months', 25, true), null);
});

