import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../admin/admin.css', import.meta.url), 'utf8');

test('system workspace section headings are visually separated', () => {
  assert.match(css, /\.main \.panel>h2\s*\{[^}]*border-bottom/s);
  assert.match(css, /\.main \.panel>h2\s*\{[^}]*font-size/s);
});

test('security forms and system tables remain readable on narrow screens', () => {
  assert.match(css, /\.main \.panel input\[type=password\]\s*\{[^}]*width:\s*100%/s);
  assert.match(css, /\.main \.panel \.table-wrap\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.main \.panel>h2\s*\{[^}]*margin/s);
});

test('security password fields have accessible show and hide controls', () => {
  const app = readFileSync(new URL('../admin/app.js', import.meta.url), 'utf8');
  assert.match(app, /function passwordVisibility\s*\(/);
  assert.match(app, /passwordVisibility\(cur,/);
  assert.match(app, /passwordVisibility\(nxt,/);
  assert.match(app, /passwordVisibility\(np,/);
  assert.match(app, /aria-pressed/);
});
