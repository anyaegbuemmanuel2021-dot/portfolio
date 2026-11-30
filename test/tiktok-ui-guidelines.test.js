import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const admin = readFileSync(new URL('../admin/views.js', import.meta.url), 'utf8');

test('TikTok review screen previews the actual video before the creator consents to publish', () => {
  assert.match(admin, /const videoPreview = h\('video'/);
  assert.match(admin, /controls:\s*true/);
  assert.match(admin, /playsinline:\s*true/);
  assert.match(admin, /videoPreview\.hidden\s*=\s*!showVideo/);
  assert.match(admin, /videoPreview\.src\s*=\s*media\.value/);
  assert.match(admin, /social-tiktok-media-preview-wrap[^;]*mediaPreview,\s*videoPreview/s);
});
