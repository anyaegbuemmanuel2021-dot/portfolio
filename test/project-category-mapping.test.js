import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('CMS maps project categories to the five public project filters', async () => {
  const source = await readFile(new URL('../public/assets/js/cms.js', import.meta.url), 'utf8');
  assert.match(source, /function projectCategory\(p\)/);
  assert.match(source, /'full-stack': 'fullstack'/);
  assert.match(source, /'ai-powered': 'ai'/);
  assert.match(source, /'business-platform': 'business'/);
  assert.match(source, /website: 'web'/);
  assert.match(source, /experimental: 'experimental'/);
  assert.match(source, /card\.dataset\.category = projectCategory\(p\)/);
});
