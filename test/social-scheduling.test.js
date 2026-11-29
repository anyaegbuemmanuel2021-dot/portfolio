import test from 'node:test';
import assert from 'node:assert/strict';
import { socialService } from '../server/services/social.js';

function schedulingDb(initial = {}) {
  const post = { id: 'post-1', article_id: 'article-1', platform: 'facebook', caption: 'A useful update', link_url: 'https://example.com/article', media_url: null, status: 'draft', scheduled_at: null, schedule_timezone: 'Africa/Lagos', ...initial };
  const state = { post, updates: [] };
  return {
    state,
    async query(sql, params = []) {
      if (sql.startsWith('SELECT id,article_id,platform,status FROM social_posts WHERE id=$1')) return { rows: [{ id: post.id, article_id: post.article_id, platform: post.platform, status: post.status }] };
      if (sql.startsWith('UPDATE social_posts SET') && sql.includes('WHERE id=$')) {
        state.updates.push({ sql, params });
        if (sql.includes('scheduled_at')) {
          post.status = params.includes('approved') ? 'approved' : post.status;
          const scheduled = params.find(value => typeof value === 'string' && value.includes('T') && value.endsWith('Z'));
          post.scheduled_at = scheduled || null;
        }
        return { rowCount: 1, rows: [{ id: post.id }] };
      }
      if (sql === 'SELECT * FROM social_posts WHERE id=$1') return { rows: [post] };
      throw new Error('Unexpected SQL: ' + sql);
    },
  };
}

test('scheduling requires an approved non-TikTok post and stores its UTC time zone metadata', async () => {
  const db = schedulingDb();
  const social = socialService(db);
  const scheduledAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await assert.rejects(() => social.update('post-1', { scheduled_at: scheduledAt, schedule_timezone: 'Africa/Lagos' }), /approve/i);
  db.state.post.status = 'approved';
  const result = await social.update('post-1', { status: 'approved', scheduled_at: scheduledAt, schedule_timezone: 'Africa/Lagos' });
  assert.equal(result.status, 'approved');
  assert.ok(db.state.updates.some(update => update.sql.includes('scheduled_at')));
});

test('TikTok cannot be placed in the unattended social scheduler', async () => {
  const db = schedulingDb({ platform: 'tiktok', status: 'approved' });
  const social = socialService(db);
  await assert.rejects(() => social.update('post-1', { scheduled_at: new Date(Date.now() + 3600000).toISOString(), schedule_timezone: 'Africa/Lagos' }), /TikTok/i);
});

test('scheduler rejects invalid and past delivery times', async () => {
  const db = schedulingDb({ status: 'approved' });
  const social = socialService(db);
  await assert.rejects(() => social.update('post-1', { scheduled_at: 'not-a-date', schedule_timezone: 'Africa/Lagos' }), /date|time/i);
  await assert.rejects(() => social.update('post-1', { scheduled_at: new Date(Date.now() - 60000).toISOString(), schedule_timezone: 'Africa/Lagos' }), /future/i);
});
