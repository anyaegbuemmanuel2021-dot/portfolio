import test from 'node:test';
import assert from 'node:assert/strict';
import { socialService } from '../server/services/social.js';

test('TikTok provider 4xx errors remain actionable API errors instead of generic server errors', async () => {
  const { socialPublishFailureStatus } = await import('../server/routes/social-integrations.js');
  assert.equal(socialPublishFailureStatus({ providerHttpStatus: 403 }), 403);
  assert.equal(socialPublishFailureStatus({ providerHttpStatus: 429 }), 429);
  assert.equal(socialPublishFailureStatus({ providerHttpStatus: 503 }), 502);
  assert.equal(socialPublishFailureStatus(new Error('unexpected failure')), 502);
});

test('TikTok falls back to inbox upload only for the unaudited Direct Post restriction when upload scope is granted', async () => {
  const { shouldFallbackToTikTokInbox } = await import('../server/services/social-oauth.js');
  assert.equal(shouldFallbackToTikTokInbox({ providerCode: 'unaudited_client_can_only_post_to_private_accounts' }, true), true);
  assert.equal(shouldFallbackToTikTokInbox({ providerCode: 'unaudited_client_can_only_post_to_private_accounts' }, false), false);
  assert.equal(shouldFallbackToTikTokInbox({ providerCode: 'url_ownership_unverified' }, true), false);
});

test('social integration inventory includes Facebook, Instagram, LinkedIn, X and TikTok', async () => {
  const linkedin = { status: async () => ({ connected: false, configured: false }) };
  const social = socialService({ query: async () => ({ rows: [] }) }, { linkedin });
  const connections = await social.connections();
  assert.deepEqual(connections.map(item => item.platform), ['facebook', 'instagram', 'linkedin', 'x', 'tiktok']);
});

test('social integrations never report a connection merely because legacy static credentials exist', async () => {
  const names = ['FACEBOOK_PAGE_ID', 'FACEBOOK_PAGE_ACCESS_TOKEN', 'INSTAGRAM_BUSINESS_ACCOUNT_ID', 'INSTAGRAM_ACCESS_TOKEN'];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  for (const name of names) process.env[name] = 'configured-but-not-oauth-connected';
  try {
    const linkedin = { status: async () => ({ connected: false, configured: false }) };
    const social = socialService({ query: async () => ({ rows: [] }) }, { linkedin });
    const connections = await social.connections();
    assert.equal(connections.find(item => item.platform === 'facebook').connected, false);
    assert.equal(connections.find(item => item.platform === 'instagram').connected, false);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

test('social connection inventory degrades gracefully when a provider status lookup times out', async () => {
  const linkedin = { status: async () => { throw new Error('database connection timeout'); } };
  const oauth = { status: async platform => {
    if (platform === 'instagram') throw new Error('database connection timeout');
    return { platform, configured: false, connected: false };
  } };
  const social = socialService({ query: async () => ({ rows: [] }) }, { linkedin, oauth });
  const connections = await social.connections();
  assert.equal(connections.length, 5);
  assert.equal(connections.find(item => item.platform === 'instagram').unavailable, true);
  assert.equal(connections.find(item => item.platform === 'linkedin').unavailable, true);
  assert.equal(connections.find(item => item.platform === 'facebook').connected, false);
});

test('social summary remains available when LinkedIn status lookup times out', async () => {
  const linkedin = { status: async () => { throw new Error('database connection timeout'); } };
  const social = socialService({ query: async () => ({ rows: [] }) }, { linkedin });
  const summary = await social.summary();
  assert.equal(summary.linkedin.unavailable, true);
  assert.equal(summary.automatic_delivery, false);
});

test('social calendar combines scheduled article dates with actual platform post outcomes and counts unscheduled drafts', async () => {
  const db = { query: async (sql) => {
    if (sql.includes('FROM social_posts s JOIN articles a')) return { rows: [
      { id: 'post-1', article_id: 'article-1', platform: 'instagram', status: 'published', event_at: '2026-11-12T10:00:00.000Z', article_title: 'Published article', article_slug: 'published-article' },
      { id: 'post-2', article_id: 'article-2', platform: 'x', status: 'failed', event_at: '2026-11-13T11:00:00.000Z', article_title: 'Failed article', article_slug: 'failed-article' },
    ] };
    if (sql.includes("FROM articles") && sql.includes("status = 'scheduled'")) return { rows: [
      { id: 'article-3', title: 'Future article', slug: 'future-article', excerpt: 'A future article', publish_at: '2026-11-20T09:00:00.000Z' },
    ] };
    if (sql.includes('COUNT(*) AS count FROM social_posts')) return { rows: [{ count: '4' }] };
    throw new Error('Unexpected SQL: ' + sql);
  } };
  const social = socialService(db);
  const result = await social.calendar({ from: '2026-11-01T00:00:00.000Z', to: '2026-12-01T00:00:00.000Z' });
  assert.equal(result.events.length, 3);
  assert.deepEqual(result.events.map(event => event.type), ['post', 'post', 'article']);
  assert.equal(result.events[0].platform, 'instagram');
  assert.equal(result.events[1].status, 'failed');
  assert.equal(result.events[2].status, 'scheduled');
  assert.equal(result.events[2].article_title, 'Future article');
  assert.equal(result.unscheduled_count, 4);
});

test('TikTok Cloudinary assets are served from the verified portfolio origin', async () => {
  const { tiktokMediaDeliveryUrl } = await import('../server/routes/social-integrations.js');
  const result = tiktokMediaDeliveryUrl(
    'https://res.cloudinary.com/example-cloud/image/upload/v123/article.jpg',
    'post-123',
    { siteUrl: 'https://portfolio.example', cloudName: 'example-cloud' },
  );
  assert.equal(result, 'https://portfolio.example/api/social/posts/post-123/tiktok-media');
});

test('TikTok leaves non-Cloudinary media URLs unchanged and rejects a mismatched Cloudinary account', async () => {
  const { tiktokMediaDeliveryUrl } = await import('../server/routes/social-integrations.js');
  assert.equal(
    tiktokMediaDeliveryUrl('https://media.example.com/article.jpg', 'post-123', { siteUrl: 'https://portfolio.example', cloudName: 'example-cloud' }),
    'https://media.example.com/article.jpg',
  );
  assert.throws(
    () => tiktokMediaDeliveryUrl('https://res.cloudinary.com/other-cloud/image/upload/a.jpg', 'post-123', { siteUrl: 'https://portfolio.example', cloudName: 'example-cloud' }),
    /Cloudinary asset does not match/,
  );
});

test('TikTok Direct Post enforces commercial disclosure, privacy and creator video duration', async () => {
  const { validateTikTokPublishOptions } = await import('../server/services/tiktok-compliance.js');
  const creator = { privacy_level_options: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'], max_video_post_duration_sec: 60 };
  assert.equal(validateTikTokPublishOptions(creator, { privacy_level: 'PUBLIC_TO_EVERYONE', media_type: 'photo' }), true);
  assert.throws(
    () => validateTikTokPublishOptions(creator, { privacy_level: 'PUBLIC_TO_EVERYONE', media_type: 'photo', brand_organic: true }),
    /Enable the commercial content disclosure setting/,
  );
  assert.throws(
    () => validateTikTokPublishOptions(creator, { privacy_level: 'PUBLIC_TO_EVERYONE', media_type: 'photo', commercial_disclosure: true }),
    /indicate if your content promotes/,
  );
  assert.throws(
    () => validateTikTokPublishOptions(creator, { privacy_level: 'SELF_ONLY', media_type: 'photo', commercial_disclosure: true, brand_content: true }),
    /must be set to Everyone or Friends/,
  );
  assert.throws(
    () => validateTikTokPublishOptions({ ...creator, privacy_level_options: ['FOLLOWER_OF_CREATOR'] }, { privacy_level: 'FOLLOWER_OF_CREATOR', media_type: 'photo', commercial_disclosure: true, brand_content: true }),
    /must be set to Everyone or Friends/,
  );
  assert.throws(
    () => validateTikTokPublishOptions(creator, { privacy_level: 'PUBLIC_TO_EVERYONE', media_type: 'video', video_duration_sec: 61 }),
    /60 second limit/,
  );
  assert.equal(validateTikTokPublishOptions(creator, { privacy_level: 'PUBLIC_TO_EVERYONE', media_type: 'video', video_duration_sec: 60 }), true);
});

test('TikTok Direct Post refuses to start when creator_info says the creator cannot post now', async () => {
  const { validateTikTokPublishOptions } = await import('../server/services/tiktok-compliance.js');
  const creator = { can_post: false, privacy_level_options: ['PUBLIC_TO_EVERYONE'] };
  assert.throws(
    () => validateTikTokPublishOptions(creator, { privacy_level: 'PUBLIC_TO_EVERYONE', media_type: 'photo' }),
    /cannot publish right now/i,
  );
});
