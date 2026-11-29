import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../admin/admin.css', import.meta.url), 'utf8');

test('security and system sections have clear visual hierarchy', () => {
  assert.match(css, /\.system-workspace\s+\.system-section\s*\{[^}]*border/s);
  assert.match(css, /\.system-workspace\s+\.system-section\s+h2\s*\{[^}]*font-size/s);
});

test('security forms and session tables remain readable on narrow screens', () => {
  assert.match(css, /\.system-workspace\s+input\[type=password\]\s*\{[^}]*width:\s*100%/s);
  assert.match(css, /\.system-workspace\s+\.table-wrap\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.system-workspace\s+\.system-section\s*\{[^}]*padding/s);
});
