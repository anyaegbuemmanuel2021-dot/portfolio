import test from 'node:test';
import assert from 'node:assert/strict';
import { socialOAuthService } from '../server/services/social-oauth.js';
import { oauthSecurity } from '../server/services/oauth-security.js';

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
