import assert from 'node:assert/strict';
import test from 'node:test';
import { ownerBusinessProfileSchema } from '../owner-profile-utils.js';

const validProfile = {
  name: '  Kedai Lokal  ',
  categoryId: 2,
  description: '  Kopi dan makanan ringan  ',
  address: 'Jl. Kampus No. 1',
  phone: '08123456789',
  openingHours: '08.00–21.00',
  priceMin: 5000,
  priceMax: 25000,
  longitude: 106.1,
  latitude: -2.07,
};

test('trims owner profile text and normalizes an empty description', () => {
  const parsed = ownerBusinessProfileSchema.parse({
    ...validProfile,
    description: '   ',
  });

  assert.equal(parsed.name, 'Kedai Lokal');
  assert.equal(parsed.description, null);
});

test('rejects invalid coordinates and an inverted price range', () => {
  assert.equal(ownerBusinessProfileSchema.safeParse({
    ...validProfile,
    latitude: 91,
  }).success, false);

  assert.equal(ownerBusinessProfileSchema.safeParse({
    ...validProfile,
    priceMin: 30000,
    priceMax: 25000,
  }).success, false);
});
