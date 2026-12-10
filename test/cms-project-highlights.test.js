import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const cms = await readFile(new URL('../public/assets/js/cms.js', import.meta.url), 'utf8');

test('CMS homepage project cards include problem and contribution facts from structured descriptions', () => {
  assert.match(cms, /function projectHighlights\(src\)/);
  assert.match(cms, /function descriptionOverview\(src\)/);
  assert.match(cms, /function makeProject\(p, i, detailed\)/);
  assert.match(cms, /featured\.slice\(0, 4\)[\s\S]*makeProject\(p, i, true\)/);
  assert.match(cms, /className = 'project-card__facts'/);
});
