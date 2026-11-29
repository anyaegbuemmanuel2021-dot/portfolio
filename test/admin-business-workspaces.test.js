import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../admin/admin.css', import.meta.url), 'utf8');

test('lead details present as a polished responsive information panel', () => {
  assert.match(css, /\.main\s+\.kv\s*\{[^}]*display:\s*grid/s);
  assert.match(css, /\.main\s+\.kv\s+dd\s*\{[^}]*overflow-wrap:\s*anywhere/s);
});

test('analytics metric cards have consistent hierarchy and responsive density', () => {
  assert.match(css, /\.main\s+\.cards\s*>\s*\.card\s*\{[^}]*min-width:\s*0/s);
  assert.match(css, /\.main\s+\.cards\s*>\s*\.card\s+\.n\s*\{[^}]*font-variant-numeric:\s*tabular-nums/s);
});

test('email and advertising workspaces keep their tabs and tables usable on mobile', () => {
  assert.match(css, /\.main\s+\.tabs\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.main\s+\.table-wrap\s*\{[^}]*max-width:\s*100%/s);
});
