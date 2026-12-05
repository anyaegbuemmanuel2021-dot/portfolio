import test from 'node:test';
import assert from 'node:assert/strict';
import { isActivePublicCv } from '../server/lib/media-access.js';

const siteUrl = 'https://portfolio.example';

test('only the currently configured same-origin CV media URL is public', () => {
  assert.equal(isActivePublicCv({ key: 'uploads/2026/cv.pdf', cvUrl: '/api/media/file?key=uploads%2F2026%2Fcv.pdf', siteUrl }), true);
  assert.equal(isActivePublicCv({ key: 'uploads/2026/other.pdf', cvUrl: '/api/media/file?key=uploads%2F2026%2Fcv.pdf', siteUrl }), false);
});

test('external URLs and unrelated media endpoints are not treated as public CV files', () => {
  assert.equal(isActivePublicCv({ key: 'uploads/cv.pdf', cvUrl: 'https://files.example/cv.pdf', siteUrl }), false);
  assert.equal(isActivePublicCv({ key: 'uploads/cv.pdf', cvUrl: 'https://portfolio.example/api/media/file?key=uploads%2Fcv.pdf', siteUrl: 'https://other.example' }), false);
  assert.equal(isActivePublicCv({ key: 'uploads/cv.pdf', cvUrl: '/api/media/file?key=uploads%2Fcv.pdf&other=1', siteUrl }), true);
  assert.equal(isActivePublicCv({ key: 'uploads/cv.pdf', cvUrl: '/api/media/file?key=uploads%2Fcv.pdf', siteUrl: '' }), false);
});
