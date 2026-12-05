import test from 'node:test';
import assert from 'node:assert/strict';
import { safeUrl } from '../server/lib/validate.js';

test('safeUrl accepts a local relative CV file path', () => {
  assert.equal(safeUrl('assets/files/Emmanuel_Anyaegbu_CV.pdf'), true);
});

test('safeUrl continues to accept root-relative and HTTPS URLs', () => {
  assert.equal(safeUrl('/assets/files/cv.pdf'), true);
  assert.equal(safeUrl('https://res.cloudinary.com/example/image/upload/profile.jpg'), true);
});

test('safeUrl rejects protocol-relative and executable URLs', () => {
  assert.equal(safeUrl('//evil.example/cv.pdf'), false);
  assert.equal(safeUrl('javascript:alert(1)'), false);
  assert.equal(safeUrl('data:text/html,hello'), false);
});
