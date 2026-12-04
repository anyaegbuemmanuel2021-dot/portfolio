import test from 'node:test';
import assert from 'node:assert/strict';
import { publicRoutes } from '../server/routes/public.js';

test('public homepage content loads independent database reads concurrently', async () => {
  const handlers = new Map();
  const app = { get(path, handler) { handlers.set(path, handler); }, post() {} };
  let activeQueries = 0;
  let maxConcurrentQueries = 0;
  const db = {
    async query(sql) {
      activeQueries++;
      maxConcurrentQueries = Math.max(maxConcurrentQueries, activeQueries);
      await new Promise(resolve => setTimeout(resolve, 5));
      activeQueries--;
      return /COUNT\(\*\)/i.test(sql) ? { rows: [{ c: '0' }] } : { rows: [] };
    }
  };

  publicRoutes(app, {
    db,
    ads: { network: async () => ({}) },
    articles: {},
    leads: {},
    analytics: {},
    email: {}
  });

  await handlers.get('/api/content')({});
  assert.ok(
    maxConcurrentQueries > 1,
    `expected independent homepage queries to overlap, observed maximum concurrency ${maxConcurrentQueries}`
  );
});
