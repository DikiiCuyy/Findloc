import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateSaleLines } from '../sales-utils.js';

test('calculates line totals and subtotal using server prices', () => {
  const result = calculateSaleLines([
    { itemId: 1, name: 'Kopi', price: 18000, quantity: 2 },
    { itemId: 2, name: 'Roti', price: 14000, quantity: 1 },
  ]);
  assert.equal(result.subtotal, 50000);
  assert.deepEqual(result.lines.map((line) => line.lineTotal), [36000, 14000]);
});

test('rejects invalid quantities and unsafe totals', () => {
  assert.throws(() => calculateSaleLines([{ itemId: 1, name: 'Kopi', price: 1000, quantity: 0 }]));
  assert.throws(() => calculateSaleLines([
    { itemId: 1, name: 'Kopi', price: Number.MAX_SAFE_INTEGER, quantity: 2 },
  ]));
});
