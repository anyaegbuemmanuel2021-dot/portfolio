import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../admin/admin.css', import.meta.url), 'utf8');

test('article editor gives writing space and metadata a balanced desktop layout', () => {
  assert.match(css, /\.editor\.wide\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1\.6fr\)\s+minmax\(280px,\s*\.9fr\)/s);
  assert.match(css, /@media\s*\(max-width:\s*900px\)[\s\S]*?\.editor\.wide\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
});

test('article filters and editor controls remain readable on narrow screens', () => {
  assert.match(css, /\.article-filters\s*\{[^}]*min-width:\s*0/s);
  assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.article-filters\s+\.row\s*\{[^}]*align-items:\s*stretch/s);
});

test('media library uses roomy responsive cards with clear image previews', () => {
  assert.match(css, /\.media-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(100%,\s*190px\),\s*1fr\)\)/s);
  assert.match(css, /\.media-item\s+img\s*\{[^}]*aspect-ratio:\s*4\s*\/\s*3/s);
});
