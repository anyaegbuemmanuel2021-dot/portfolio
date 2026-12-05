import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveImageDimensions } from '../server/services/media.js';

test('image dimensions fall back to the image decoder for valid JPEG variants the header parser cannot read', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const dimensions = await resolveImageDimensions(jpeg, 'jpeg', async () =>
    () => ({ metadata: async () => ({ width: 1600, height: 1200 }) })
  );
  assert.deepEqual(dimensions, { width: 1600, height: 1200 });
});

test('image decoder fallback still rejects missing or invalid dimensions', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  await assert.rejects(
    () => resolveImageDimensions(jpeg, 'jpeg', async () =>
      () => ({ metadata: async () => ({ width: 0, height: 1200 }) })
    ),
    /Image dimensions could not be verified/
  );
});

test('image decoder fallback enforces the existing pixel safety limit', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  await assert.rejects(
    () => resolveImageDimensions(jpeg, 'jpeg', async () =>
      () => ({ metadata: async () => ({ width: 100000, height: 100000 }) })
    ),
    /40 megapixel limit/
  );
});
