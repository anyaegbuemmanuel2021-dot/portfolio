import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsService } from '../server/services/analytics.js';

test('visitor intelligence stores full IP and parsed device details for an opted-in page view', async () => {
  const queries = [];
  const db = { query: async (sql, params = []) => { queries.push({ sql, params }); return { rows: [], rowCount: 1 }; } };
  const service = analyticsService(db, { siteHost: 'portfolio.example' });
  await service.track({ path: '/projects', referrer: 'https://www.linkedin.com/feed', screen: '1920x1080', language: 'en-US' }, {
    ip: '203.0.113.42', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', dnt: false
  });
  const detail = queries.find(q => q.sql.includes('INSERT INTO visitor_details'));
  assert.ok(detail, 'a detailed visitor record should be inserted');
  assert.equal(detail.params[1], '203.0.113.42');
  assert.equal(detail.params[2], '/projects');
  assert.equal(detail.params[6], 'desktop');
  assert.equal(detail.params[8], 'Windows');
  assert.equal(detail.params[9], 'Chrome');
  assert.equal(detail.params[10], '1920x1080');
});

test('visitor intelligence does not store a detailed record when DNT is enabled', async () => {
  const queries = [];
  const db = { query: async (sql, params = []) => { queries.push(sql); return { rows: [], rowCount: 1 }; } };
  const service = analyticsService(db, { siteHost: 'portfolio.example' });
  await service.track({ path: '/', screen: '390x844' }, { ip: '203.0.113.9', ua: 'Mozilla/5.0 Chrome/120', dnt: true });
  assert.equal(queries.some(sql => sql.includes('INSERT INTO visitor_details')), false);
});

test('visitor intelligence distinguishes Android tablets from phones', async () => {
  const queries = [];
  const db = { query: async (sql, params = []) => { queries.push({ sql, params }); return { rows: [], rowCount: 1 }; } };
  const service = analyticsService(db, { siteHost: 'portfolio.example' });
  await service.track({ path: '/tablet' }, {
    ip: '203.0.113.10', ua: 'Mozilla/5.0 (Linux; Android 14; SM-X700 Build/UP1A.231005.007) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36', dnt: false
  });
  const detail = queries.find(q => q.sql.includes('INSERT INTO visitor_details'));
  assert.equal(detail.params[6], 'tablet');
  assert.equal(detail.params[7], 'SM-X700');
});

test('visitor intelligence marks an unrecognized user agent as unknown, not desktop', async () => {
  const queries = [];
  const db = { query: async (sql, params = []) => { queries.push({ sql, params }); return { rows: [], rowCount: 1 }; } };
  const service = analyticsService(db, { siteHost: 'portfolio.example' });
  await service.track({ path: '/unknown' }, { ip: '203.0.113.11', ua: 'CustomClient/1.0', dnt: false });
  const detail = queries.find(q => q.sql.includes('INSERT INTO visitor_details'));
  assert.equal(detail.params[6], 'unknown');
  assert.equal(detail.params[8], 'Other');
  assert.equal(detail.params[9], 'Other');
});

test('visitor intelligence extracts Pixel phone model without the Android build identifier', async () => {
  const queries = [];
  const db = { query: async (sql, params = []) => { queries.push({ sql, params }); return { rows: [], rowCount: 1 }; } };
  const service = analyticsService(db, { siteHost: 'portfolio.example' });
  await service.track({ path: '/phone' }, {
    ip: '203.0.113.12', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UP1A.231005.007; wv) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36', dnt: false
  });
  const detail = queries.find(q => q.sql.includes('INSERT INTO visitor_details'));
  assert.equal(detail.params[6], 'mobile');
  assert.equal(detail.params[7], 'Pixel 8');
});
