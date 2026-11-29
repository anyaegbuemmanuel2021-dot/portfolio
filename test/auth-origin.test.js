import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedRequestOrigin } from '../server/lib/http.js';

const trusted = new Set(['https://anyaegbu-emmanuel.onrender.com', 'https://anyaegbuemmanuel.dev']);

test('authenticated mutations accept an exact trusted Origin', () => {
  assert.equal(isAllowedRequestOrigin({ origin: 'https://anyaegbu-emmanuel.onrender.com' }, trusted), true);
});

test('authenticated mutations accept a trusted Referer when Origin is absent', () => {
  assert.equal(isAllowedRequestOrigin({ referer: 'https://anyaegbuemmanuel.dev/admin/' }, trusted), true);
});

test('authenticated mutations reject missing Origin and Referer', () => {
  assert.equal(isAllowedRequestOrigin({}, trusted), false);
});

test('authenticated mutations reject an untrusted Origin even with a trusted Referer', () => {
  assert.equal(isAllowedRequestOrigin({ origin: 'https://attacker.example', referer: 'https://anyaegbuemmanuel.dev/admin/' }, trusted), false);
});

test('authenticated mutations reject malformed or opaque Referer values', () => {
  assert.equal(isAllowedRequestOrigin({ referer: 'not a URL' }, trusted), false);
  assert.equal(isAllowedRequestOrigin({ origin: 'null' }, trusted), false);
});
