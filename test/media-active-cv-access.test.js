import test from 'node:test';
import assert from 'node:assert/strict';
import { isActivePublicCv } from '../server/lib/media-access.js';

const siteUrl = 'https://portfolio.example';
const key = 'uploads/2026/12/c0678cb9-6856-45e3-ae6b-9a7dae397e67.pdf';
const cloudName = 'dwgprfdoa';

test('only the currently configured same-origin CV media URL is public', () => {
  assert.equal(isActivePublicCv({ key: 'uploads/2026/cv.pdf', cvUrl: '/api/media/file?key=uploads%2F2026%2Fcv.pdf', siteUrl }), true);
  assert.equal(isActivePublicCv({ key: 'uploads/2026/other.pdf', cvUrl: '/api/media/file?key=uploads%2F2026%2Fcv.pdf', siteUrl }), false);
});

test('the active CV can use its exact Cloudinary raw-upload URL', () => {
  assert.equal(isActivePublicCv({
    key,
    cvUrl: `https://res.cloudinary.com/${cloudName}/raw/upload/${key}`,
    siteUrl,
    cloudName
  }), true);
});

test('Cloudinary public access is limited to the configured account and exact raw file key', () => {
  const url = `https://res.cloudinary.com/${cloudName}/raw/upload/${key}`;
  assert.equal(isActivePublicCv({ key: key + '.other', cvUrl: url, siteUrl, cloudName }), false);
  assert.equal(isActivePublicCv({ key, cvUrl: url.replace(cloudName, 'another-cloud'), siteUrl, cloudName }), false);
  assert.equal(isActivePublicCv({ key, cvUrl: url.replace('/raw/upload/', '/image/upload/'), siteUrl, cloudName }), false);
  assert.equal(isActivePublicCv({ key, cvUrl: url.replace('res.cloudinary.com', 'evil.example'), siteUrl, cloudName }), false);
  assert.equal(isActivePublicCv({ key, cvUrl: url + '?download=1', siteUrl, cloudName }), false);
  assert.equal(isActivePublicCv({ key, cvUrl: url, siteUrl, cloudName: '' }), false);
});

test('unrelated external URLs and foreign same-origin endpoints are not public CV files', () => {
  assert.equal(isActivePublicCv({ key: 'uploads/cv.pdf', cvUrl: 'https://files.example/cv.pdf', siteUrl, cloudName }), false);
  assert.equal(isActivePublicCv({ key: 'uploads/cv.pdf', cvUrl: 'https://portfolio.example/api/media/file?key=uploads%2Fcv.pdf', siteUrl: 'https://other.example', cloudName }), false);
  assert.equal(isActivePublicCv({ key: 'uploads/cv.pdf', cvUrl: '/api/media/file?key=uploads%2Fcv.pdf&other=1', siteUrl }), true);
  assert.equal(isActivePublicCv({ key: 'uploads/cv.pdf', cvUrl: '/api/media/file?key=uploads%2Fcv.pdf', siteUrl: '', cloudName }), false);
});
