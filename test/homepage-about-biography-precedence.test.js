import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('homepage About Me biography is applied after editable section overrides', async () => {
  const source = await readFile(new URL('../public/assets/js/cms.js', import.meta.url), 'utf8');
  const pageContentOverrides = source.indexOf('(data.page_content || [])');
  const finalBiographyApply = source.indexOf('Biography is the canonical source for the homepage About Me');
  assert.notEqual(pageContentOverrides, -1, 'page content override loop exists');
  assert.notEqual(finalBiographyApply, -1, 'final biography application exists');
  assert.ok(finalBiographyApply > pageContentOverrides, 'biography must win after homepage and page section overrides');
  const finalBlock = source.slice(finalBiographyApply, source.indexOf('async function init()', finalBiographyApply));
  assert.match(finalBlock, /text\(\$\('\.about-preview__text'\), biographyText\)/);
  assert.match(finalBlock, /text\(\$\('\.hero__desc'\), biographyText\)/);
});
