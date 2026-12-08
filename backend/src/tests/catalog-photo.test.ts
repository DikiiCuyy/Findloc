import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogPhotoExtension } from '../catalog-photo.js';

test('accepts supported image types only when their file signatures match', () => {
  assert.equal(catalogPhotoExtension('image/jpeg', Buffer.from([0xff, 0xd8, 0xff])), 'jpg');
  assert.equal(catalogPhotoExtension('image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png');
  assert.equal(catalogPhotoExtension('image/webp', Buffer.from('RIFF0000WEBP')), 'webp');
  assert.equal(catalogPhotoExtension('image/png', Buffer.from('not an image')), null);
  assert.equal(catalogPhotoExtension('image/svg+xml', Buffer.from('<svg />')), null);
});
