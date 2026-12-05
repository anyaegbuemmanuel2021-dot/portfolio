import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('homepage profile images have no hardcoded asset and share the admin-managed source', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const cms = await readFile(new URL('../public/assets/js/cms.js', import.meta.url), 'utf8');
  assert.equal(html.includes('assets/images/profile.jpg'), false);
  assert.equal(html.match(/data-profile-photo/g)?.length, 2);
  assert.match(cms, /document\\.querySelectorAll\\('\[data-profile-photo\], \.profile-photo img, \.about-preview__photo img, \.about-avatar img'\\)/);
  assert.match(cms, /document\\.querySelectorAll\\('\[data-profile-photo\], \.profile-photo img, \.about-preview__photo img, \.about-avatar img'\\)/);
});
