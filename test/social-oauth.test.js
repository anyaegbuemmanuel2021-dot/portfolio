import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { socialOAuthService } from '../server/services/social-oauth.js';
import { oauthSecurity } from '../server/services/oauth-security.js';

function bindTikTokTestClient(db) {
  const clientKey = process.env.TIKTOK_CLIENT_KEY || 'tiktok-test-client';
  process.env.TIKTOK_CLIENT_KEY = clientKey;
  db.rows.set('social_oauth_tiktok_client_key_hash', createHash('sha256').update(clientKey).digest('hex'));
}

function memoryDb() {
  const rows = new Map();
  return { rows, async query(sql, params = []) {
    if (sql.startsWith('INSERT INTO site_settings')) { rows.set(params[0], params[1]); return { rowCount: 1, rows: [] }; }
    if (sql.startsWith('SELECT value FROM site_settings')) return { rowCount: rows.has(params[0]) ? 1 : 0, rows: rows.has(params[0]) ? [{ value: rows.get(params[0]) }] : [] };
    if (sql.startsWith('DELETE FROM site_settings WHERE key=$1 RETURNING value')) {
      const value = rows.get(params[0]);
      rows.delete(params[0]);
      return { rowCount: value === undefined ? 0 : 1, rows: value === undefined ? [] : [{ value }] };
    }
    if (sql.startsWith('DELETE FROM site_settings')) { let count=0; for (const k of rows.keys()) if (k.startsWith(params[0].replace('%',''))) { rows.delete(k); count++; } return { rowCount: count, rows: [] }; }
    throw new Error('Unexpected SQL: ' + sql);
  } };
}

test('social OAuth reports providers unconfigured without secrets and never reports connected', async () => {
  const old = { META_APP_ID: process.env.META_APP_ID, META_APP_SECRET: process.env.META_APP_SECRET, X_CLIENT_ID: process.env.X_CLIENT_ID, X_CLIENT_SECRET: process.env.X_CLIENT_SECRET, TIKTOK_CLIENT_KEY: process.env.TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET: process.env.TIKTOK_CLIENT_SECRET };
  for (const key of Object.keys(old)) delete process.env[key];
  try {
    const oauth = socialOAuthService(memoryDb());
    for (const provider of ['facebook','instagram','x','tiktok']) {
      const status = await oauth.status(provider);
      assert.equal(status.configured, false);
      assert.equal(status.connected, false);
    }
    await assert.rejects(() => oauth.start('x'), /Add the X_CLIENT_ID/);
  } finally { for (const [key,value] of Object.entries(old)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
});

test('social OAuth creates provider-scoped authorization URLs with state and PKCE', async () => {
  const old = { X_CLIENT_ID: process.env.X_CLIENT_ID, X_CLIENT_SECRET: process.env.X_CLIENT_SECRET };
  process.env.X_CLIENT_ID = 'x-test-client'; process.env.X_CLIENT_SECRET = 'x-test-secret';
  try {
    const oauth = socialOAuthService(memoryDb());
    const url = new URL(await oauth.start('x'));
    assert.equal(url.origin, 'https://twitter.com');
    assert.equal(url.pathname, '/i/oauth2/authorize');
    assert.equal(url.searchParams.get('client_id'), 'x-test-client');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(url.searchParams.get('code_challenge'));
    assert.ok(url.searchParams.get('state'));
    assert.ok(url.searchParams.get('scope').includes('tweet.write'));
  } finally { if (old.X_CLIENT_ID === undefined) delete process.env.X_CLIENT_ID; else process.env.X_CLIENT_ID=old.X_CLIENT_ID; if (old.X_CLIENT_SECRET === undefined) delete process.env.X_CLIENT_SECRET; else process.env.X_CLIENT_SECRET=old.X_CLIENT_SECRET; }
});

test('Instagram uses Meta Unified Login configuration instead of the rejected standalone platform flow', async () => {
  const keys = ['META_APP_ID', 'META_APP_SECRET', 'META_LOGIN_CONFIG_ID', 'META_INSTAGRAM_LOGIN_CONFIG_ID', 'META_FACEBOOK_LOGIN_CONFIG_ID'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.META_APP_ID = 'meta-test-client';
  process.env.META_APP_SECRET = 'meta-test-secret';
  process.env.META_INSTAGRAM_LOGIN_CONFIG_ID = 'instagram-unified-config';
  delete process.env.META_LOGIN_CONFIG_ID;
  try {
    const oauth = socialOAuthService(memoryDb());
    const instagram = new URL(await oauth.start('instagram'));
    assert.equal(instagram.origin, 'https://www.facebook.com');
    assert.equal(instagram.pathname, '/v27.0/dialog/oauth');
    assert.equal(instagram.searchParams.get('client_id'), 'meta-test-client');
    assert.equal(instagram.searchParams.get('config_id'), 'instagram-unified-config');
    assert.equal(instagram.searchParams.get('override_default_response_type'), 'true');
    assert.equal(instagram.searchParams.has('scope'), false);
    assert.ok(instagram.searchParams.get('redirect_uri').endsWith('/api/integrations/instagram/callback'));
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('Instagram requires a Unified Login configuration and never silently falls back to the invalid standalone flow', async () => {
  const keys = ['META_APP_ID', 'META_APP_SECRET', 'META_LOGIN_CONFIG_ID', 'META_INSTAGRAM_LOGIN_CONFIG_ID'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.META_APP_ID = 'meta-test-client';
  process.env.META_APP_SECRET = 'meta-test-secret';
  delete process.env.META_LOGIN_CONFIG_ID;
  delete process.env.META_INSTAGRAM_LOGIN_CONFIG_ID;
  try {
    const oauth = socialOAuthService(memoryDb());
    assert.equal((await oauth.status('instagram')).configured, false);
    await assert.rejects(() => oauth.start('instagram'), /META_INSTAGRAM_LOGIN_CONFIG_ID/);
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('Instagram Unified Login exchanges the code and stores the assigned account on the Facebook Graph host', async () => {
  const keys = ['META_APP_ID', 'META_APP_SECRET', 'META_INSTAGRAM_LOGIN_CONFIG_ID', 'META_LOGIN_CONFIG_ID'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = globalThis.fetch;
  process.env.META_APP_ID = 'meta-test-client';
  process.env.META_APP_SECRET = 'meta-test-secret';
  process.env.META_INSTAGRAM_LOGIN_CONFIG_ID = 'instagram-unified-config';
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.pathname.endsWith('/oauth/access_token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'unified-test-token', token_type: 'bearer' }) };
    }
    if (url.pathname.endsWith('/me/assigned_instagram_accounts')) {
      assert.equal(url.search, '');
      return { ok: true, status: 200, json: async () => ({ data: [{ id: '17841400000000000' }] }) };
    }
    if (url.pathname.endsWith('/17841400000000000')) {
      assert.equal(url.searchParams.get('fields'), 'id,username');
      return { ok: true, status: 200, json: async () => ({ id: '17841400000000000', username: 'test_creator' }) };
    }
    throw new Error('Unexpected provider request: ' + url.href);
  };
  try {
    const db = memoryDb();
    const security = oauthSecurity(db, { secret: 'portfolio-oauth-unified-login-test-secret-2026' });
    const oauth = socialOAuthService(db, { security });
    const startUrl = new URL(await oauth.start('instagram'));
    const result = await oauth.complete('instagram', 'test-auth-code', startUrl.searchParams.get('state'));
    assert.deepEqual(result, { connected: true, account_name: 'test_creator' });
    assert.equal(calls.length, 3);
    assert.equal(calls[0].url.origin, 'https://graph.facebook.com');
    assert.equal(calls[0].url.searchParams.get('client_id'), 'meta-test-client');
    assert.equal(calls[0].url.searchParams.get('redirect_uri'), startUrl.searchParams.get('redirect_uri'));
    assert.equal(calls[1].url.origin, 'https://graph.facebook.com');
    assert.equal(calls[1].init.headers.Authorization, 'Bearer unified-test-token');
    assert.equal(calls[2].url.origin, 'https://graph.facebook.com');
    assert.equal(calls[2].init.headers.Authorization, 'Bearer unified-test-token');
    assert.equal(db.rows.get('social_oauth_instagram_account_id'), '17841400000000000');
    assert.equal(db.rows.get('social_oauth_instagram_account_name'), 'test_creator');
    assert.equal(db.rows.get('social_oauth_instagram_api_host'), 'https://graph.facebook.com');
    assert.equal(db.rows.get('social_oauth_instagram_auth_mode'), 'unified');
    assert.ok(db.rows.get('social_oauth_instagram_access_token_enc'));
  } finally {
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('Disconnecting Facebook preserves the separately authorized Instagram account', async () => {
  const db = memoryDb();
  db.rows.set('social_oauth_instagram_account_id', '17841400000000000');
  db.rows.set('social_oauth_instagram_access_token_enc', 'encrypted-instagram-token');
  const oauth = socialOAuthService(db);
  await oauth.disconnect('facebook');
  assert.equal(db.rows.get('social_oauth_instagram_account_id'), '17841400000000000');
  assert.equal(db.rows.get('social_oauth_instagram_access_token_enc'), 'encrypted-instagram-token');
});

test('Facebook still requires its own Pages Login configuration', async () => {
  const keys = ['META_APP_ID', 'META_APP_SECRET', 'META_LOGIN_CONFIG_ID', 'META_FACEBOOK_LOGIN_CONFIG_ID'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.META_APP_ID = 'meta-test-client';
  process.env.META_APP_SECRET = 'meta-test-secret';
  process.env.META_FACEBOOK_LOGIN_CONFIG_ID = 'facebook-pages-config';
  try {
    const oauth = socialOAuthService(memoryDb());
    const facebook = new URL(await oauth.start('facebook'));
    assert.equal(facebook.searchParams.get('config_id'), 'facebook-pages-config');
    assert.equal(facebook.searchParams.get('override_default_response_type'), 'true');
    assert.equal(facebook.searchParams.get('response_type'), 'code');
    assert.ok(facebook.searchParams.get('redirect_uri').endsWith('/api/integrations/facebook/callback'));
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('Facebook refuses to reuse the Instagram-only configuration when no Pages configuration exists', async () => {
  const keys = ['META_APP_ID', 'META_APP_SECRET', 'META_LOGIN_CONFIG_ID', 'META_FACEBOOK_LOGIN_CONFIG_ID', 'META_INSTAGRAM_LOGIN_CONFIG_ID'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.META_APP_ID = 'meta-test-client';
  process.env.META_APP_SECRET = 'meta-test-secret';
  process.env.META_LOGIN_CONFIG_ID = '29641980198772563';
  delete process.env.META_FACEBOOK_LOGIN_CONFIG_ID;
  try {
    const oauth = socialOAuthService(memoryDb());
    await assert.rejects(() => oauth.start('facebook'), /Facebook Login for Business configuration/);
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('Instagram Unified Login explains missing business_management access when no account assets are returned', async () => {
  const keys = ['META_APP_ID', 'META_APP_SECRET', 'META_INSTAGRAM_LOGIN_CONFIG_ID'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = globalThis.fetch;
  process.env.META_APP_ID = 'meta-test-client';
  process.env.META_APP_SECRET = 'meta-test-secret';
  process.env.META_INSTAGRAM_LOGIN_CONFIG_ID = 'instagram-unified-config';
  globalThis.fetch = async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('/oauth/access_token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'unified-test-token' }) };
    }
    if (url.pathname.endsWith('/me/assigned_instagram_accounts')) {
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    }
    throw new Error('Unexpected provider request: ' + url.href);
  };
  try {
    const db = memoryDb();
    const security = oauthSecurity(db, { secret: 'portfolio-oauth-unified-login-test-secret-2026' });
    const oauth = socialOAuthService(db, { security });
    const startUrl = new URL(await oauth.start('instagram'));
    await assert.rejects(
      () => oauth.complete('instagram', 'test-auth-code', startUrl.searchParams.get('state')),
      /business_management/,
    );
  } finally {
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('Facebook Page login explains the required Page permissions and asset when no Page is returned', async () => {
  const keys = ['META_APP_ID', 'META_APP_SECRET', 'META_FACEBOOK_LOGIN_CONFIG_ID'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = globalThis.fetch;
  process.env.META_APP_ID = 'meta-test-client';
  process.env.META_APP_SECRET = 'meta-test-secret';
  process.env.META_FACEBOOK_LOGIN_CONFIG_ID = 'facebook-pages-config';
  globalThis.fetch = async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('/oauth/access_token') && url.searchParams.get('grant_type') === 'fb_exchange_token') {
      return { ok: true, status: 200, json: async () => ({ access_token: 'long-lived-user-token', expires_in: 5184000 }) };
    }
    if (url.pathname.endsWith('/oauth/access_token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'short-lived-user-token', expires_in: 3600 }) };
    }
    if (url.pathname.endsWith('/me/accounts')) {
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    }
    throw new Error('Unexpected provider request: ' + url.href);
  };
  try {
    const db = memoryDb();
    const security = oauthSecurity(db, { secret: 'portfolio-oauth-facebook-login-test-secret-2026' });
    const oauth = socialOAuthService(db, { security });
    const startUrl = new URL(await oauth.start('facebook'));
    await assert.rejects(
      () => oauth.complete('facebook', 'test-auth-code', startUrl.searchParams.get('state')),
      /pages_show_list.*pages_manage_posts/,
    );
  } finally {
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('OAuth auto-post can be enabled and paused only for an authorized Facebook, Instagram or X account', async () => {
  const keys = ['X_CLIENT_ID', 'X_CLIENT_SECRET'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.X_CLIENT_ID = 'x-test-client';
  process.env.X_CLIENT_SECRET = 'x-test-secret';
  try {
    const db = memoryDb();
    db.rows.set('social_oauth_x_access_token_enc', 'encrypted-placeholder');
    db.rows.set('social_oauth_x_account_id', '12345');
    db.rows.set('social_oauth_x_account_name', 'test_creator');
    db.rows.set('social_oauth_x_expires_at', new Date(Date.now() + 60_000).toISOString());
    const oauth = socialOAuthService(db);
    const enabled = await oauth.setAutoPost('x', true);
    assert.equal(enabled.connected, true);
    assert.equal(enabled.auto_post_enabled, true);
    const paused = await oauth.setAutoPost('x', false);
    assert.equal(paused.auto_post_enabled, false);
    await assert.rejects(() => oauth.setAutoPost('tiktok', true), /not available for this provider/);
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});


test('TikTok OAuth requests the available inbox-upload scope by default and direct-post only when enabled', async () => {
  const keys = ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'TIKTOK_DIRECT_POST_ENABLED'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.TIKTOK_CLIENT_KEY = 'tiktok-test-client';
  process.env.TIKTOK_CLIENT_SECRET = 'tiktok-test-secret';
  delete process.env.TIKTOK_DIRECT_POST_ENABLED;
  try {
    const oauth = socialOAuthService(memoryDb());
    const uploadUrl = new URL(await oauth.start('tiktok'));
    assert.equal(uploadUrl.searchParams.get('scope'), 'video.upload');
    process.env.TIKTOK_DIRECT_POST_ENABLED = 'true';
    const directUrl = new URL(await oauth.start('tiktok'));
    assert.equal(directUrl.searchParams.get('scope'), 'video.publish,video.upload');
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('TikTok video.upload sends a creator-confirmed video to the TikTok inbox', async () => {
  const db = memoryDb();
  const security = oauthSecurity(db, { secret: 'portfolio-tiktok-upload-test-secret-2026' });
  bindTikTokTestClient(db);
  db.rows.set('social_oauth_tiktok_access_token_enc', security.encrypt('tiktok-test-token'));
  db.rows.set('social_oauth_tiktok_account_id', 'creator-open-id');
  db.rows.set('social_oauth_tiktok_granted_scopes', 'user.info.basic video.upload');
  const oldFetch = globalThis.fetch;
  let calledUrl, requestBody;
  globalThis.fetch = async (input, init = {}) => {
    calledUrl = new URL(input);
    requestBody = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ data: { publish_id: 'inbox-video-123' }, error: { code: 'ok' } }) };
  };
  try {
    const oauth = socialOAuthService(db, { security });
    const result = await oauth.publish('tiktok', { caption: 'A portfolio update', mediaUrl: 'https://media.example.com/post.mp4', mediaType: 'video', consent: true });
    assert.equal(calledUrl.pathname, '/v2/post/publish/inbox/video/init/');
    assert.equal(requestBody.source_info.source, 'PULL_FROM_URL');
    assert.equal(requestBody.source_info.video_url, 'https://media.example.com/post.mp4');
    assert.equal(result.mode, 'inbox');
    assert.equal(result.id, 'inbox-video-123');
    await assert.rejects(() => oauth.publish('tiktok', { caption: 'No consent', mediaUrl: 'https://media.example.com/post.mp4', mediaType: 'video' }), /permission to share/);
  } finally { globalThis.fetch = oldFetch; }
});

test('TikTok video.upload supports sending a photo carousel item to the TikTok inbox', async () => {
  const db = memoryDb();
  const security = oauthSecurity(db, { secret: 'portfolio-tiktok-photo-test-secret-2026' });
  bindTikTokTestClient(db);
  db.rows.set('social_oauth_tiktok_access_token_enc', security.encrypt('tiktok-test-token'));
  db.rows.set('social_oauth_tiktok_account_id', 'creator-open-id');
  db.rows.set('social_oauth_tiktok_granted_scopes', 'user.info.basic video.upload');
  const oldFetch = globalThis.fetch;
  let calledUrl, requestBody;
  globalThis.fetch = async (input, init = {}) => {
    calledUrl = new URL(input);
    requestBody = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ data: { publish_id: 'inbox-photo-123' }, error: { code: 'ok' } }) };
  };
  try {
    const oauth = socialOAuthService(db, { security });
    const result = await oauth.publish('tiktok', { caption: 'A portfolio photo', title: 'Article subtitle', description: 'Article summary Read the full article: https://portfolio.example/article', mediaUrl: 'https://media.example.com/cover.jpg', mediaType: 'photo', consent: true });
    assert.equal(calledUrl.pathname, '/v2/post/publish/content/init/');
    assert.equal(requestBody.post_mode, 'MEDIA_UPLOAD');
    assert.equal(requestBody.media_type, 'PHOTO');
    assert.deepEqual(requestBody.source_info.photo_images, ['https://media.example.com/cover.jpg']);
    assert.equal(requestBody.post_info.title, 'Article subtitle');
    assert.equal(requestBody.post_info.description, 'Article summary');
    assert.equal(result.mode, 'inbox');
  } finally { globalThis.fetch = oldFetch; }
});

test('TikTok Direct Post validates creator privacy and sends a photo only after consent', async () => {
  const db = memoryDb();
  const security = oauthSecurity(db, { secret: 'portfolio-tiktok-direct-test-secret-2026' });
  bindTikTokTestClient(db);
  db.rows.set('social_oauth_tiktok_access_token_enc', security.encrypt('tiktok-test-token'));
  db.rows.set('social_oauth_tiktok_account_id', 'creator-open-id');
  db.rows.set('social_oauth_tiktok_granted_scopes', 'user.info.basic video.publish video.upload');
  const oldFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input); calls.push({ url, body: init.body ? JSON.parse(init.body) : null });
    if (url.pathname.endsWith('/creator_info/query/')) return { ok: true, status: 200, json: async () => ({ data: { privacy_level_options: ['SELF_ONLY'], comment_disabled: false } }) };
    return { ok: true, status: 200, json: async () => ({ data: { publish_id: 'direct-photo-123' }, error: { code: 'ok' } }) };
  };
  try {
    const oauth = socialOAuthService(db, { security });
    const result = await oauth.publish('tiktok', { caption: 'Direct photo', mediaUrl: 'https://media.example.com/cover.jpg', mediaType: 'photo', privacyLevel: 'SELF_ONLY', autoAddMusic: true, consent: true });
    assert.equal(calls[1].url.pathname, '/v2/post/publish/content/init/');
    assert.equal(calls[1].body.post_mode, 'DIRECT_POST');
    assert.equal(calls[1].body.post_info.privacy_level, 'SELF_ONLY');
    assert.equal(calls[1].body.post_info.auto_add_music, true);
    assert.equal(result.mode, 'direct');
  } finally { globalThis.fetch = oldFetch; }
});


test('TikTok connection succeeds with video.upload when optional profile scope is not granted', async () => {
  const db = memoryDb();
  const keys = ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'TIKTOK_DIRECT_POST_ENABLED'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.TIKTOK_CLIENT_KEY = 'tiktok-test-client';
  process.env.TIKTOK_CLIENT_SECRET = 'tiktok-test-secret';
  delete process.env.TIKTOK_DIRECT_POST_ENABLED;
  const security = oauthSecurity(db, { secret: 'portfolio-tiktok-scope-fallback-secret-2026' });
  const oldFetch = globalThis.fetch;
  let profileRequested = false;
  globalThis.fetch = async input => {
    const url = new URL(input);
    if (url.pathname === '/v2/oauth/token/') {
      return { ok: true, status: 200, json: async () => ({
        access_token: 'video-upload-token',
        refresh_token: 'video-upload-refresh-token',
        expires_in: 3600,
        open_id: 'sandbox-open-id',
        scope: 'video.upload',
      }) };
    }
    if (url.pathname === '/v2/user/info/') {
      profileRequested = true;
      return { ok: false, status: 401, json: async () => ({
        error: { code: 'scope_not_authorized', message: 'The user did not authorize the scope required for completing this request.' },
      }) };
    }
    throw new Error('Unexpected TikTok request: ' + url.href);
  };
  try {
    const oauth = socialOAuthService(db, { security });
    const authorization = new URL(await oauth.start('tiktok'));
    const result = await oauth.complete('tiktok', 'test-authorization-code', authorization.searchParams.get('state'));
    const status = await oauth.status('tiktok');
    assert.equal(result.connected, true);
    assert.equal(profileRequested, false);
    assert.equal(status.connected, true);
    assert.equal(status.account_name, 'TikTok creator');
    assert.equal(db.rows.get('social_oauth_tiktok_client_key_hash'), createHash('sha256').update('tiktok-test-client').digest('hex'));
    assert.deepEqual(status.granted_scopes, ['video.upload']);
  } finally {
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});


test('TikTok connection rejects tokens without a Content Posting API scope with a clear error', async () => {
  const db = memoryDb();
  const keys = ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.TIKTOK_CLIENT_KEY = 'tiktok-test-client';
  process.env.TIKTOK_CLIENT_SECRET = 'tiktok-test-secret';
  const security = oauthSecurity(db, { secret: 'portfolio-tiktok-missing-post-scope-secret-2026' });
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input);
    if (url.pathname === '/v2/oauth/token/') {
      return { ok: true, status: 200, json: async () => ({
        access_token: 'profile-only-token',
        expires_in: 3600,
        open_id: 'profile-only-open-id',
        scope: 'user.info.basic',
      }) };
    }
    if (url.pathname === '/v2/user/info/') {
      return { ok: true, status: 200, json: async () => ({ data: { user: { open_id: 'profile-only-open-id', display_name: 'Creator' } } }) };
    }
    throw new Error('Unexpected TikTok request: ' + url.href);
  };
  try {
    const oauth = socialOAuthService(db, { security });
    const authorization = new URL(await oauth.start('tiktok'));
    await assert.rejects(
      () => oauth.complete('tiktok', 'test-authorization-code', authorization.searchParams.get('state')),
      /did not grant video\.upload or video\.publish/,
    );
    assert.equal(db.rows.has('social_oauth_tiktok_access_token_enc'), false);
  } finally {
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});


test('social provider profile URLs reject arbitrary hosts and redirect-capable schemes', async () => {
  const { validateSocialProfileUrl } = await import('../server/services/social-oauth.js');
  assert.equal(validateSocialProfileUrl('https://graph.facebook.com/v27.0/me/accounts'), 'https://graph.facebook.com/v27.0/me/accounts');
  assert.equal(validateSocialProfileUrl('https://api.x.com/2/users/me'), 'https://api.x.com/2/users/me');
  for (const value of [
    'http://graph.facebook.com/me',
    'https://attacker.example/collect',
    'https://graph.facebook.com.attacker.example/me',
    'https://user:pass@graph.facebook.com/me',
    'https://graph.facebook.com:8443/me',
    'file:///etc/passwd',
  ]) assert.throws(() => validateSocialProfileUrl(value), /untrusted|invalid/i);
});

test('Instagram API host configuration is restricted to official Meta Graph origins', async () => {
  const { validateInstagramApiOrigin } = await import('../server/services/social-oauth.js');
  assert.equal(validateInstagramApiOrigin('https://graph.facebook.com'), 'https://graph.facebook.com');
  assert.equal(validateInstagramApiOrigin('https://graph.instagram.com/'), 'https://graph.instagram.com');
  for (const value of ['http://graph.facebook.com', 'https://attacker.example', 'https://graph.facebook.com.evil.example', 'https://graph.facebook.com:8443']) {
    assert.throws(() => validateInstagramApiOrigin(value), /Untrusted|Invalid/);
  }
});


test('TikTok Direct Post includes creator-selected commercial disclosure and AI-generated declaration', async () => {
  const db = memoryDb();
  const security = oauthSecurity(db, { secret: 'portfolio-tiktok-disclosure-test-secret-2026' });
  bindTikTokTestClient(db);
  db.rows.set('social_oauth_tiktok_access_token_enc', security.encrypt('tiktok-test-token'));
  db.rows.set('social_oauth_tiktok_account_id', 'creator-open-id');
  db.rows.set('social_oauth_tiktok_granted_scopes', 'video.publish video.upload');
  const oldFetch = globalThis.fetch;
  let publishBody;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/creator_info/query/')) return { ok: true, status: 200, json: async () => ({ data: { privacy_level_options: ['PUBLIC_TO_EVERYONE'], comment_disabled: false } }) };
    publishBody = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ data: { publish_id: 'direct-photo-disclosure' }, error: { code: 'ok' } }) };
  };
  try {
    const oauth = socialOAuthService(db, { security });
    await oauth.publish('tiktok', {
      caption: 'Article caption', title: 'Article subtitle', description: 'Article summary Read the full article: https://portfolio.example/article',
      mediaUrl: 'https://media.example.com/cover.jpg', mediaType: 'photo',
      privacyLevel: 'PUBLIC_TO_EVERYONE', consent: true,
      brandContent: true, brandOrganic: false, isAigc: true,
    });
    assert.equal(publishBody.post_info.brand_content_toggle, true);
    assert.equal(publishBody.post_info.brand_organic_toggle, false);
    assert.equal(publishBody.is_aigc, true);
    assert.equal(publishBody.post_info.title, 'Article subtitle');
    assert.equal(publishBody.post_info.description, 'Article summary');
  } finally { globalThis.fetch = oldFetch; }
});

test('TikTok API errors retain the provider code, log ID and HTTP status for diagnosis', async () => {
  const db = memoryDb();
  const security = oauthSecurity(db, { secret: 'portfolio-tiktok-error-diagnostic-secret-2026' });
  bindTikTokTestClient(db);
  db.rows.set('social_oauth_tiktok_access_token_enc', security.encrypt('tiktok-test-token'));
  db.rows.set('social_oauth_tiktok_account_id', 'creator-open-id');
  db.rows.set('social_oauth_tiktok_granted_scopes', 'video.publish video.upload');
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('/creator_info/query/')) return { ok: true, status: 200, json: async () => ({ data: { privacy_level_options: ['SELF_ONLY'] } }) };
    return { ok: true, status: 200, json: async () => ({ data: {}, error: {
      code: 'url_ownership_unverified',
      message: 'The URL ownership could not be verified.',
      log_id: 'tiktok-diagnostic-log-123',
    } }) };
  };
  try {
    const oauth = socialOAuthService(db, { security });
    await assert.rejects(
      () => oauth.publish('tiktok', { caption: 'Test', mediaUrl: 'https://media.example.com/cover.jpg', mediaType: 'photo', privacyLevel: 'SELF_ONLY', consent: true }),
      error => error.providerCode === 'url_ownership_unverified'
        && error.providerLogId === 'tiktok-diagnostic-log-123'
        && error.providerHttpStatus === 200,
    );
  } finally { globalThis.fetch = oldFetch; }
});

test('TikTok unaudited Direct Post rejection explains the separate audit and client-key checks', async () => {
  const db = memoryDb();
  const security = oauthSecurity(db, { secret: 'portfolio-tiktok-audit-rejection-test-secret-2026' });
  bindTikTokTestClient(db);
  db.rows.set('social_oauth_tiktok_access_token_enc', security.encrypt('tiktok-test-token'));
  db.rows.set('social_oauth_tiktok_account_id', 'creator-open-id');
  db.rows.set('social_oauth_tiktok_granted_scopes', 'video.publish video.upload');
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('/creator_info/query/')) return { ok: true, status: 200, json: async () => ({ data: { privacy_level_options: ['SELF_ONLY'] } }) };
    return { ok: true, status: 403, json: async () => ({ data: { error: {
      code: 'unaudited_client_can_only_post_to_private_accounts',
      message: 'Please review our integration guidelines at https://developers.tiktok.com/doc/content-sharing-guidelines/',
      log_id: 'tiktok-direct-audit-log-456',
    } }, reason: 'Forbidden' }) };
  };
  try {
    const oauth = socialOAuthService(db, { security });
    await assert.rejects(
      () => oauth.publish('tiktok', { caption: 'Test', mediaUrl: 'https://media.example.com/cover.jpg', mediaType: 'photo', privacyLevel: 'SELF_ONLY', consent: true }),
      error => error.providerCode === 'unaudited_client_can_only_post_to_private_accounts'
        && error.providerLogId === 'tiktok-direct-audit-log-456'
        && /Direct Post audit/i.test(error.message)
        && /TIKTOK_CLIENT_KEY/i.test(error.message)
        && /reconnect/i.test(error.message),
    );
  } finally { globalThis.fetch = oldFetch; }
});

test('TikTok requires reconnection when the stored app client key differs from the configured key', async () => {
  const keys = ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'];
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.TIKTOK_CLIENT_KEY = 'audited-client-key';
  process.env.TIKTOK_CLIENT_SECRET = 'audited-client-secret';
  try {
    const db = memoryDb();
    const security = oauthSecurity(db, { secret: 'portfolio-tiktok-client-binding-test-secret-2026' });
    db.rows.set('social_oauth_tiktok_access_token_enc', security.encrypt('old-client-token'));
    db.rows.set('social_oauth_tiktok_account_id', 'creator-open-id');
    db.rows.set('social_oauth_tiktok_granted_scopes', 'video.publish video.upload');
    db.rows.set('social_oauth_tiktok_client_key_hash', createHash('sha256').update('previous-client-key').digest('hex'));
    const oauth = socialOAuthService(db, { security });
    const state = await oauth.status('tiktok');
    assert.equal(state.connected, false);
    assert.equal(state.reconnect_required, true);
    assert.match(state.last_error, /audited Direct Post app/i);
    await assert.rejects(
      () => oauth.creatorInfo(),
      /audited Direct Post app/i,
    );
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('TikTok legacy authorizations without app-key metadata remain connected until verified', async () => {
  const old = process.env.TIKTOK_CLIENT_KEY;
  process.env.TIKTOK_CLIENT_KEY = 'current-audited-client-key';
  try {
    const db = memoryDb();
    const security = oauthSecurity(db, { secret: 'portfolio-tiktok-legacy-client-binding-test-secret-2026' });
    db.rows.set('social_oauth_tiktok_access_token_enc', security.encrypt('legacy-token'));
    db.rows.set('social_oauth_tiktok_account_id', 'creator-open-id');
    db.rows.set('social_oauth_tiktok_granted_scopes', 'video.publish video.upload');
    const oauth = socialOAuthService(db, { security });
    const state = await oauth.status('tiktok');
    assert.equal(state.connected, true);
    assert.equal(state.reconnect_required, false);
  } finally {
    if (old === undefined) delete process.env.TIKTOK_CLIENT_KEY; else process.env.TIKTOK_CLIENT_KEY = old;
  }
});


test('X publish errors preserve HTTP status and provider error details', async () => {
  const oldFetch = globalThis.fetch;
  const db = memoryDb();
  const security = oauthSecurity(db, { secret: 'portfolio-x-publish-diagnostics-test-secret-2026' });
  db.rows.set('social_oauth_x_access_token_enc', security.encrypt('x-user-access-token'));
  globalThis.fetch = async (input, init = {}) => {
    assert.equal(String(input), 'https://api.x.com/2/tweets');
    assert.equal(init.method, 'POST');
    return {
      ok: false,
      status: 403,
      json: async () => ({
        title: 'Client Forbidden',
        detail: 'The project is not enrolled for this endpoint.',
        type: 'client-not-enrolled',
      }),
    };
  };
  try {
    const oauth = socialOAuthService(db, { security });
    await assert.rejects(
      () => oauth.publish('x', { caption: 'A test article post' }),
      error => {
        assert.match(error.message, /project is not enrolled/i);
        assert.equal(error.providerHttpStatus, 403);
        assert.equal(error.providerCode, 'client-not-enrolled');
        return true;
      },
    );
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('X HTTP 402 publishing errors explain the developer-credit requirement', async () => {
  const oldFetch = globalThis.fetch;
  const db = memoryDb();
  const security = oauthSecurity(db, { secret: 'portfolio-x-publish-diagnostics-test-secret-2026' });
  db.rows.set('social_oauth_x_access_token_enc', security.encrypt('x-user-access-token'));
  globalThis.fetch = async (input, init = {}) => {
    assert.equal(String(input), 'https://api.x.com/2/tweets');
    assert.equal(init.method, 'POST');
    return {
      ok: false,
      status: 402,
      json: async () => ({ title: 'Payment Required', detail: 'credits depleted', type: 'credits-depleted' }),
    };
  };
  try {
    const oauth = socialOAuthService(db, { security });
    await assert.rejects(
      () => oauth.publish('x', { caption: 'A test article post' }),
      error => {
        assert.equal(error.providerHttpStatus, 402);
        assert.match(error.message, /credits/i);
        assert.match(error.message, /X Developer Console/i);
        return true;
      },
    );
  } finally {
    globalThis.fetch = oldFetch;
  }
});


test('Facebook publishes MP4 article media as a native Page video instead of a link feed post', async () => {
  const db = memoryDb();
  const security = oauthSecurity(db, { secret: 'portfolio-facebook-video-test-secret-2026' });
  db.rows.set('social_oauth_facebook_access_token_enc', security.encrypt('facebook-page-token'));
  db.rows.set('social_oauth_facebook_account_id', 'test-page-123');
  const oldFetch = globalThis.fetch;
  let calledUrl, requestBody;
  globalThis.fetch = async (input, init = {}) => {
    calledUrl = new URL(input);
    requestBody = new URLSearchParams(init.body);
    return { ok: true, status: 200, json: async () => ({ id: 'test-page-123_987654' }) };
  };
  try {
    const oauth = socialOAuthService(db, { security });
    const result = await oauth.publish('facebook', {
      caption: 'An article with background music',
      mediaUrl: 'https://media.example.com/article-video.mp4',
      linkUrl: 'https://portfolio.example/articles/example',
    });
    assert.equal(calledUrl.pathname, '/v27.0/test-page-123/videos');
    assert.equal(requestBody.get('file_url'), 'https://media.example.com/article-video.mp4');
    assert.equal(requestBody.get('description'), 'An article with background music');
    assert.equal(requestBody.has('link'), false);
    assert.equal(result.media_type, 'video');
  } finally { globalThis.fetch = oldFetch; }
});
