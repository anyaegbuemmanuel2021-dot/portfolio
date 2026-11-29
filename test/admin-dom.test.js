import test from 'node:test';
import assert from 'node:assert/strict';
import { replaceChildren } from '../admin/ui.js';

test('replaceChildren appends each DOM node as a child instead of stringifying an array', () => {
  const first = { nodeType: 1 }, second = { nodeType: 1 };
  let received;
  const parent = { replaceChildren(...children) { received = children; } };
  replaceChildren(parent, [first, second]);
  assert.deepEqual(received, [first, second]);
});

test('replaceChildren supports a single empty-state node', () => {
  const emptyState = { nodeType: 1 };
  let received;
  const parent = { replaceChildren(...children) { received = children; } };
  replaceChildren(parent, [emptyState]);
  assert.deepEqual(received, [emptyState]);
});
