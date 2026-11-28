import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Instagram Unified Login setup does not require a Facebook Page or ad account', async () => {
  const [oauth, admin] = await Promise.all([
    readFile(new URL('../server/services/social-oauth.js', import.meta.url), 'utf8'),
    readFile(new URL('../admin/views.js', import.meta.url), 'utf8'),
  ]);

  assert.match(oauth, /System-user access token/);
  assert.match(oauth, /A Facebook Page is not required for Instagram/);
  assert.match(oauth, /existing Instagram Professional account as the required asset/);
  assert.match(admin, /A Facebook Page is not required for Instagram/);
  assert.match(admin, /Do not create or select a Facebook Page or ad account for Instagram/);
  assert.match(admin, /Facebook publishing is a separate, optional connection/);
});
