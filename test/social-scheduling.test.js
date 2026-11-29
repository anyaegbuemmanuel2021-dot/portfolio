import test from 'node:test';
import assert from 'node:assert/strict';
import { socialService } from '../server/services/social.js';

function schedulingDb(initial = {}) {
  const post = { id: 'post-1', article_id: 'article-1', platform: 'facebook', caption: 'A useful update', link_url: 'https://example.com/article', media_url: null, status: 'draft', scheduled_at: null, schedule_timezone: 'Africa/Lagos', ...initial };
  const state = { post, updates: [], events: [] };
  return {
    state,
    async query(sql, params = []) {
      if (sql.startsWith('SELECT id,article_id,platform,status,scheduled_at FROM social_posts WHERE id=$1')) return { rows: [{ id: post.id, article_id: post.article_id, platform: post.platform, status: post.status, scheduled_at: post.scheduled_at }] };
      if (sql.startsWith('SELECT id FROM social_posts WHERE id=$1')) return { rows: params[0] === post.id ? [{ id: post.id }] : [] };
      if (sql.startsWith('INSERT INTO social_post_events')) { state.events.push({ event_type: params[2], status: params[3], scheduled_at: params[4], published_at: params[5], details_json: params[6], occurred_at: params[7] }); return { rowCount: 1, rows: [] }; }
      if (sql.startsWith('SELECT id,event_type,status,scheduled_at,published_at,details_json,occurred_at FROM social_post_events')) return { rows: state.events };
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
  const social = socialService(db, { oauth: { status: async () => ({ connected: true }) } });
  const scheduledAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await assert.rejects(() => social.update('post-1', { scheduled_at: scheduledAt, schedule_timezone: 'Africa/Lagos' }), /approve/i);
  db.state.post.status = 'approved';
  const result = await social.update('post-1', { status: 'approved', scheduled_at: scheduledAt, schedule_timezone: 'Africa/Lagos' });
  assert.equal(result.status, 'approved');
  assert.ok(db.state.updates.some(update => update.sql.includes('scheduled_at')));
  await social.update('post-1', { status: 'approved', scheduled_at: null });
  const history = await social.history('post-1');
  assert.ok(history.some(event => event.event_type === 'scheduled'));
  assert.ok(history.some(event => event.event_type === 'schedule_cancelled'));
});

test('TikTok cannot be placed in the unattended social scheduler', async () => {
  const db = schedulingDb({ platform: 'tiktok', status: 'approved' });
  const social = socialService(db);
  await assert.rejects(() => social.update('post-1', { scheduled_at: new Date(Date.now() + 3600000).toISOString(), schedule_timezone: 'Africa/Lagos' }), /TikTok/i);
});

test('scheduler rejects invalid and past delivery times', async () => {
  const db = schedulingDb({ status: 'approved' });
  const social = socialService(db, { oauth: { status: async () => ({ connected: true }) } });
  await assert.rejects(() => social.update('post-1', { scheduled_at: 'not-a-date', schedule_timezone: 'Africa/Lagos' }), /date|time/i);
  await assert.rejects(() => social.update('post-1', { scheduled_at: new Date(Date.now() - 60000).toISOString(), schedule_timezone: 'Africa/Lagos' }), /future/i);
});


test('due scheduled Facebook posts publish once and persist the provider receipt', async () => {
  const calls = [];
  const db = { async query(sql, params = []) {
    if (sql.startsWith('SELECT s.id,s.platform,s.caption,s.link_url,s.media_url')) return { rows: [{
      id: 'scheduled-1', platform: 'facebook', caption: 'Scheduled update',
      link_url: 'https://example.com/story', media_url: null,
      article_title: 'Story', article_excerpt: 'Summary', article_content_html: '',
      article_image: null,
    }] };
    if (sql.startsWith('INSERT INTO social_post_events')) return { rowCount: 1, rows: [] };
    if (sql.startsWith("UPDATE social_posts SET status='publishing'")) return { rowCount: 1, rows: [{ id: 'scheduled-1' }] };
    if (sql.startsWith("UPDATE social_posts SET status='published'")) { calls.push({ saved: params[0], url: params[1] }); return { rowCount: 1, rows: [] }; }
    throw new Error('Unexpected SQL: ' + sql);
  } };
  const oauth = {
    status: async platform => ({ connected: platform === 'facebook' }),
    publish: async (platform, payload) => { calls.push({ platform, payload }); return { id: 'provider-123', url: 'https://facebook.com/post/123' }; },
  };
  const social = socialService(db, { oauth });
  const result = await social.publishDuePosts();
  assert.equal(result.processed, 1);
  assert.deepEqual(result.results.map(item => item.status), ['published']);
  assert.equal(calls[0].platform, 'facebook');
  assert.equal(calls[1].url, 'https://facebook.com/post/123');
});

test('due scheduled posts fail visibly when the account is disconnected', async () => {
  const updates = [];
  const db = { async query(sql, params = []) {
    if (sql.startsWith('SELECT s.id,s.platform,s.caption,s.link_url,s.media_url')) return { rows: [{
      id: 'scheduled-2', platform: 'x', caption: 'Scheduled update',
      link_url: 'https://example.com/story', media_url: null,
      article_title: 'Story', article_excerpt: 'Summary', article_content_html: '', article_image: null,
    }] };
    if (sql.startsWith('INSERT INTO social_post_events')) return { rowCount: 1, rows: [] };
    if (sql.startsWith("UPDATE social_posts SET status='publishing'")) return { rowCount: 1, rows: [{ id: 'scheduled-2' }] };
    if (sql.startsWith("UPDATE social_posts SET status='failed'")) { updates.push(params[0]); return { rowCount: 1, rows: [] }; }
    throw new Error('Unexpected SQL: ' + sql);
  } };
  const social = socialService(db, { oauth: { status: async () => ({ connected: false }) } });
  const result = await social.publishDuePosts();
  assert.equal(result.results[0].status, 'draft');
  assert.match(updates[0], /disconnected/i);
});


test('delivery history returns ordered event details and rejects unknown posts', async () => {
  const db = schedulingDb();
  const social = socialService(db);
  await social.recordEvent('post-1', 'scheduled', { status: 'approved', scheduled_at: '2026-12-01T09:00:00.000Z' }, { timezone: 'Africa/Lagos' });
  const events = await social.history('post-1');
  assert.equal(events.length, 1);
  assert.equal(events[0].event_type, 'scheduled');
  assert.equal(events[0].scheduled_at, '2026-12-01T09:00:00.000Z');
  assert.deepEqual(events[0].details, { timezone: 'Africa/Lagos' });
  await assert.rejects(() => social.history('missing-post'), /not found/i);
});


test('bulk publish queues connected drafts and approved posts, while leaving TikTok and disconnected channels untouched', async () => {
  const posts = [
    { id: 'fb-draft', platform: 'facebook', status: 'draft' },
    { id: 'li-approved', platform: 'linkedin', status: 'approved' },
    { id: 'ig-draft', platform: 'instagram', status: 'draft' },
    { id: 'tiktok-draft', platform: 'tiktok', status: 'draft' },
  ];
  const queued = [], events = [];
  const db = { async query(sql, params = []) {
    if (sql.startsWith("SELECT id,platform,status FROM social_posts WHERE status IN")) return { rows: sql.includes('ANY($1)') ? posts.filter(post => params[0].includes(post.id)) : posts };
    if (sql.startsWith("UPDATE social_posts SET status='approved',scheduled_at=")) {
      queued.push({ id: params[2], scheduled_at: params[0], timezone: params[1] });
      return { rowCount: 1, rows: [{ id: params[2] }] };
    }
    if (sql.startsWith('INSERT INTO social_post_events')) {
      events.push({ id: params[1], event: params[2], status: params[3], details: JSON.parse(params[6]) });
      return { rowCount: 1, rows: [] };
    }
    throw new Error('Unexpected SQL: ' + sql);
  } };
  const oauth = { status: async platform => ({ connected: platform !== 'instagram' }) };
  const linkedin = { status: async () => ({ connected: true }) };
  const social = socialService(db, { oauth, linkedin });
  const result = await social.queueAllDrafts();
  assert.deepEqual(queued.map(item => item.id), ['fb-draft', 'li-approved']);
  assert.equal(result.queued, 2);
  assert.equal(result.skipped, 2);
  assert.equal(result.queued_by_platform.facebook, 1);
  assert.equal(result.queued_by_platform.linkedin, 1);
  assert.match(result.results.find(item => item.id === 'ig-draft').reason, /not connected/i);
  assert.match(result.results.find(item => item.id === 'tiktok-draft').reason, /creator-confirmed/i);
  assert.equal(events.length, 2);
  assert.ok(events.every(event => event.event === 'scheduled' && event.details.mode === 'bulk_publish'));
});


test('selected bulk publishing only queues the selected connected drafts', async () => {
  const posts = [
    { id: 'chosen', platform: 'facebook', status: 'draft' },
    { id: 'not-chosen', platform: 'x', status: 'draft' },
  ];
  const queued = [];
  const db = { async query(sql, params = []) {
    if (sql.startsWith("SELECT id,platform,status FROM social_posts WHERE status IN")) return { rows: posts.filter(post => params[0].includes(post.id)) };
    if (sql.startsWith("UPDATE social_posts SET status='approved',scheduled_at=")) { queued.push(params[2]); return { rowCount: 1, rows: [{ id: params[2] }] }; }
    if (sql.startsWith('INSERT INTO social_post_events')) return { rowCount: 1, rows: [] };
    throw new Error('Unexpected SQL: ' + sql);
  } };
  const oauth = { status: async () => ({ connected: true }) };
  const social = socialService(db, { oauth });
  const result = await social.queueAllDrafts({ ids: ['chosen'] });
  assert.deepEqual(queued, ['chosen']);
  assert.equal(result.queued, 1);
  assert.equal(result.results[0].id, 'chosen');
});
