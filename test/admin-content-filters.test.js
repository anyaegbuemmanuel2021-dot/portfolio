import test from 'node:test';
import assert from 'node:assert/strict';
import { socialService } from '../server/services/social.js';
import { articleService } from '../server/services/articles.js';

test('social post listing applies all filters and returns complete pagination metadata', async () => {
  const calls = [];
  const db = { async query(sql, params = []) {
    calls.push({ sql, params });
    if (sql.startsWith('SELECT COUNT(*) AS count FROM social_posts')) return { rows: [{ count: '34' }] };
    if (sql.startsWith('SELECT s.*')) return { rows: [{ id: 'post-11', status: 'failed', platform: 'linkedin' }] };
    throw new Error('Unexpected SQL: ' + sql);
  } };
  const service = socialService(db);
  const result = await service.list({ status: 'failed', platform: 'linkedin', q: 'launch update', from: '2026-11-01', to: '2026-11-29', page: 2, limit: 10 });
  assert.equal(result.total, 34);
  assert.equal(result.page, 2);
  assert.equal(result.pages, 4);
  assert.equal(result.rows[0].id, 'post-11');
  assert.match(calls[0].sql, /s\.status=\$1/);
  assert.match(calls[0].sql, /s\.platform=\$2/);
  assert.match(calls[0].sql, /LOWER\(s\.caption\) LIKE \$3/);
  assert.match(calls[0].sql, /DATE\(s\.created_at\) >= DATE\(\$4\)/);
  assert.match(calls[0].sql, /DATE\(s\.created_at\) <= DATE\(\$5\)/);
  assert.deepEqual(calls[1].params, ['failed', 'linkedin', '%launch update%', '2026-11-01', '2026-11-29']);
  assert.match(calls[1].sql, /LIMIT 10 OFFSET 10$/);
});

test('social post listing rejects unsupported status and platform filters', async () => {
  const service = socialService({ query: async () => ({ rows: [] }) });
  await assert.rejects(() => service.list({ status: 'queued' }), /Unsupported social post status/);
  await assert.rejects(() => service.list({ platform: 'myspace' }), /Unsupported social platform/);
});

test('article admin listing supports status, search, date and safe sort filters', async () => {
  const calls = [];
  const db = { async query(sql, params = []) {
    calls.push({ sql, params });
    if (sql.startsWith('SELECT COUNT(*) AS c FROM articles')) return { rows: [{ c: '6' }] };
    if (sql.startsWith('SELECT id,title,slug,status')) return { rows: [{ id: 'article-1', status: 'published' }] };
    throw new Error('Unexpected SQL: ' + sql);
  } };
  const service = articleService(db, { syncUsage: async () => {} });
  const result = await service.listAdmin({ status: 'published', q: 'portfolio', from: '2026-11-01', to: '2026-11-29', sort: 'oldest', page: 2, limit: 3 });
  assert.equal(result.total, 6);
  assert.equal(result.page, 2);
  assert.match(calls[0].sql, /status = \$1/);
  assert.match(calls[0].sql, /title ILIKE \$2 OR excerpt ILIKE \$2/);
  assert.match(calls[0].sql, /DATE\(updated_at\) >= DATE\(\$3\)/);
  assert.match(calls[0].sql, /DATE\(updated_at\) <= DATE\(\$4\)/);
  assert.match(calls[1].sql, /ORDER BY updated_at ASC LIMIT 3 OFFSET 3/);
});

test('article admin listing rejects unsupported status filters and defaults to recent updates', async () => {
  const db = { async query(sql) {
    if (sql.startsWith('SELECT COUNT(*) AS c FROM articles')) return { rows: [{ c: '0' }] };
    if (sql.startsWith('SELECT id,title,slug,status')) return { rows: [] };
    throw new Error('Unexpected SQL: ' + sql);
  } };
  const service = articleService(db, { syncUsage: async () => {} });
  await assert.rejects(() => service.listAdmin({ status: 'archived' }), /Invalid article status filter/);
  const result = await service.listAdmin({});
  assert.equal(result.page, 1);
});
