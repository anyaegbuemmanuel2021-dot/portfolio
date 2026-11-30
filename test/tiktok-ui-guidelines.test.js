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

test('TikTok connection workspace offers reconnection when the app client key changed', () => {
  assert.match(admin, /connection\.reconnect_required\s*\?\s*\{ label: 'Reconnect required'/);
  assert.match(admin, /connection\.reconnect_required\s*\?\s*'Reconnect TikTok'/);
});

test('TikTok media preview accessibility labels are fixed text, not article content', () => {
  assert.match(admin, /alt: 'TikTok photo preview'/);
  assert.match(admin, /'aria-label': 'TikTok video preview'/);
  assert.doesNotMatch(admin, /alt: \(post\.article_title/);
  assert.doesNotMatch(admin, /'aria-label': \(post\.article_title/);
});
