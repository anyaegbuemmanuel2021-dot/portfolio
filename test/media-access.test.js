import test from 'node:test';
import assert from 'node:assert/strict';
import { isPublicMediaType } from '../server/lib/security.js';

test('only supported raster images are public media assets', () => {
  for (const type of ['image/png', 'image/jpeg', 'image/gif', 'image/webp']) {
    assert.equal(isPublicMediaType(type), true, type);
  }
});

test('documents and unknown media types are private by default', () => {
  for (const type of ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'application/octet-stream', 'image/svg+xml']) {
    assert.equal(isPublicMediaType(type), false, type);
  }
});
