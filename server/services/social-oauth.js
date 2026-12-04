import { randomBytes, createHash } from 'node:crypto';
import { config } from '../config.js';
import { HttpError } from '../lib/validate.js';
import { oauthSecurity } from './oauth-security.js';

const META_VERSION = process.env.META_GRAPH_VERSION || 'v27.0';
const callbacks = {
  facebook: process.env.META_FACEBOOK_REDIRECT_URI || config.siteUrl + '/api/integrations/facebook/callback',
  instagram: process.env.META_INSTAGRAM_REDIRECT_URI || config.siteUrl + '/api/integrations/instagram/callback',
  x: process.env.X_REDIRECT_URI || config.siteUrl + '/api/integrations/x/callback',
  tiktok: process.env.TIKTOK_REDIRECT_URI || config.siteUrl + '/api/integrations/tiktok/callback',
};
const metaScopes = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish'];
const providerKeys = {
  facebook: { id: 'META_APP_ID', secret: 'META_APP_SECRET' },
  instagram: { id: 'META_APP_ID', secret: 'META_APP_SECRET' },
  x: { id: 'X_CLIENT_ID', secret: 'X_CLIENT_SECRET' },
  tiktok: { id: 'TIKTOK_CLIENT_KEY', secret: 'TIKTOK_CLIENT_SECRET' },
};
const safeJson = async response => response.json().catch(() => ({}));
export function metaApiError(response, data = {}, fallback = 'Meta API request failed') {
  const details = data?.error || data?.data?.error || (Array.isArray(data?.errors) ? data.errors[0] : {}) || {};
  const message = details.message || data?.error_description || data?.message || data?.detail || fallback + ' (HTTP ' + response.status + ')';
  const error = new Error(message);
  error.providerHttpStatus = Number(response.status) || null;
  error.providerCode = details.code == null ? null : String(details.code);
  error.providerSubcode = details.error_subcode == null ? null : String(details.error_subcode);
  error.providerType = details.type || null;
  error.providerTraceId = details.fbtrace_id || data?.fbtrace_id || null;
  return error;
}
const xApiError = (response, data, fallback) => {
  const providerErrors = Array.isArray(data?.errors) ? data.errors : [];
  const first = providerErrors[0] || data?.error || {};
  const messages = [
    data?.detail,
    first?.message,
    first?.detail,
    first?.title,
    data?.error_description,
  ].filter(value => typeof value === 'string' && value.trim());
  const providerMessage = [...new Set(messages)][0] || fallback;
  const message = response.status === 402
    ? providerMessage + ' Check the X Developer Console credit balance for the app connected to this portfolio; X will continue rejecting publishing requests until credits are available.'
    : providerMessage;
  const error = new Error(message + ' (HTTP ' + response.status + ')');
  error.providerHttpStatus = Number(response.status) || null;
  error.providerCode = first?.type || first?.code || data?.type || data?.code || null;
  error.providerLogId = data?.request_id || data?.trace_id || null;
  return error;
};
const tiktokErrorDetails = data => data?.error || data?.data?.error || {};
const hasTikTokApiError = data => {
  const code = tiktokErrorDetails(data).code;
  return Boolean(code && code !== 'ok');
};
const tiktokApiError = (response, data, fallback) => {
  const details = tiktokErrorDetails(data);
  let message = details.message || data?.message || data?.data?.message || fallback + ' (HTTP ' + response.status + ')';
  if (details.code === 'unaudited_client_can_only_post_to_private_accounts') {
    message = 'TikTok rejected Direct Post because the app associated with this access token is not recognised as having passed the Content Posting API Direct Post audit. Verify that the Direct Post audit is approved for the same TikTok app whose client key is configured as TIKTOK_CLIENT_KEY in Render. The app Production status being Live is a separate review and does not replace the Direct Post audit. If the Render client key was changed after this TikTok account was connected, reconnect the account after confirming the audited app key.';
  }
  const error = new Error(message);
  error.providerCode = details.code && details.code !== 'ok' ? String(details.code) : null;
  error.providerLogId = details.log_id || details.logId || null;
  error.providerHttpStatus = Number(response.status) || null;
  return error;
};
const providerFetch = (url, options = {}) => fetch(url, { ...options, redirect: 'error' });
const PROFILE_API_HOSTS = new Set(['graph.facebook.com', 'graph.instagram.com', 'api.x.com', 'open.tiktokapis.com']);

export function validateSocialProfileUrl(value) {
  let target;
  try { target = new URL(String(value || '')); } catch { throw new Error('Provider returned an invalid profile URL'); }
  if (target.protocol !== 'https:' || target.username || target.password || target.port || !PROFILE_API_HOSTS.has(target.hostname.toLowerCase())) {
    throw new Error('Provider returned an untrusted profile URL');
  }
  return target.href;
}

export function validateInstagramApiOrigin(value) {
  let target;
  try { target = new URL(String(value || '')); } catch { throw new Error('Invalid Instagram API host'); }
  if (target.protocol !== 'https:' || target.username || target.password || target.port
    || !['graph.facebook.com', 'graph.instagram.com'].includes(target.hostname.toLowerCase())
    || target.pathname !== '/' || target.search || target.hash) {
    throw new Error('Untrusted Instagram API host');
  }
  return target.origin;
}
const tiktokClientKeyHash = value => value ? createHash('sha256').update(String(value)).digest('hex') : null;
const tiktokClientKeyReconnectMessage = 'This TikTok account was authorized with a different or unverified developer app key. Confirm TIKTOK_CLIENT_KEY in Render is the key for the audited Direct Post app, then reconnect TikTok so the account authorization is bound to that app.';

export function shouldFallbackToTikTokInbox(error, canUpload) {
  return Boolean(canUpload && error?.providerCode === 'unaudited_client_can_only_post_to_private_accounts');
}

const cleanTikTokCopy = value => String(value || '')
  .replace(/\b(?:read|view)\s+(?:the\s+)?full\s+article\b\s*:?/gi, ' ')
  .replace(/\b(?:read|view)\s+more\b\s*:?/gi, ' ')
  .replace(/https?:\/\/[^\s<>()]+/gi, ' ')
  .replace(/\bwww\.[^\s<>()]+/gi, ' ')
  .replace(/\s+/g, ' ').trim();
const validMedia = value => {
  if (!value) return null;
  let url; try { url = new URL(String(value)); } catch { throw new HttpError(422, 'Media URL must be a public HTTPS URL'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new HttpError(422, 'Media URL must be a public HTTPS URL');
  return url.href;
};

export function socialOAuthService(db, { security = oauthSecurity(db) } = {}) {
  const key = (provider, name) => 'social_oauth_' + provider + '_' + name;
  const get = async (provider, name) => (await db.query('SELECT value FROM site_settings WHERE key=$1', [key(provider, name)])).rows[0]?.value ?? null;
  const set = async (provider, name, value) => db.query(
    'INSERT INTO site_settings (key,value,updated_at) VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value=$2,updated_at=$3',
    [key(provider, name), value == null ? null : String(value), new Date().toISOString()],
  );
  const remove = async provider => db.query("DELETE FROM site_settings WHERE key LIKE $1", ['social_oauth_' + provider + '_%']);
  const instagramApiHost = async () => validateInstagramApiOrigin((await get('instagram', 'api_host')) || 'https://graph.instagram.com');
  const configured = p => {
    if (!providerKeys[p] || !process.env[providerKeys[p].id] || !process.env[providerKeys[p].secret]) return false;
    if (p === 'facebook') return Boolean(process.env.META_FACEBOOK_LOGIN_CONFIG_ID);
    if (p === 'instagram') return Boolean(process.env.META_INSTAGRAM_LOGIN_CONFIG_ID || process.env.META_LOGIN_CONFIG_ID);
    return true;
  };
  const exchange = async (url, body, headers = {}) => {
    const response = await providerFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body), signal: AbortSignal.timeout(20000), redirect: 'error' });
    const data = await safeJson(response);
    if (!response.ok || data.error || data.error_description) throw new Error(data.error_description || data.error?.message || data.message || 'Provider token exchange failed (HTTP ' + response.status + ')');
    return data;
  };
  const profileFetch = async (url, token) => {
    const trustedUrl = validateSocialProfileUrl(url);
    // Provider pagination and redirects are untrusted input. Keep bearer tokens
    // on the provider API origin and fail closed rather than following redirects.
    const response = await providerFetch(trustedUrl, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000), redirect: 'error' });
    const data = await safeJson(response);
    if (!response.ok || data.errors?.length || data.error) throw metaApiError(response, data, 'Provider profile request failed');
    return data;
  };
  async function saveTokens(provider, data, profile) {
    if (!data.access_token) throw new Error('The provider did not return an access token');
    await set(provider, 'access_token_enc', security.encrypt(data.access_token));
    if (data.refresh_token) await set(provider, 'refresh_token_enc', security.encrypt(data.refresh_token));
    await set(provider, 'expires_at', data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : '');
    await set(provider, 'account_id', String(profile.id || profile.open_id || profile.user_id || ''));
    await set(provider, 'account_name', String(profile.name || profile.username || profile.display_name || ''));
  }
  async function start(provider) {
    if (!providerKeys[provider]) throw new HttpError(404, 'Unknown social provider');
    const clientId = process.env[providerKeys[provider].id];
    const secret = process.env[providerKeys[provider].secret];
    if (!clientId || !secret) throw new HttpError(503, 'Add the ' + providerKeys[provider].id + ' and ' + providerKeys[provider].secret + ' to the Render environment before connecting.');
    if (provider === 'instagram' && !(process.env.META_INSTAGRAM_LOGIN_CONFIG_ID || process.env.META_LOGIN_CONFIG_ID)) {
      throw new HttpError(503, 'Instagram Unified Login is not configured. Add the Instagram-only Facebook Login for Business configuration ID as META_INSTAGRAM_LOGIN_CONFIG_ID in Render. Do not reuse the Facebook Pages configuration.');
    }
    if (provider === 'facebook' && !process.env.META_FACEBOOK_LOGIN_CONFIG_ID) {
      throw new HttpError(503, 'Facebook Login for Business configuration is missing. Add META_FACEBOOK_LOGIN_CONFIG_ID in Render.');
    }
    const verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const instagramLoginConfigId = process.env.META_INSTAGRAM_LOGIN_CONFIG_ID || process.env.META_LOGIN_CONFIG_ID;
    const state = await security.createState(provider, {
      verifier,
      redirectUri: callbacks[provider],
      ...(provider === 'instagram' ? { mode: 'unified' } : {}),
    });
    let url;
    if (provider === 'facebook') {
      url = new URL('https://www.facebook.com/' + META_VERSION + '/dialog/oauth');
      const loginConfigId = process.env.META_FACEBOOK_LOGIN_CONFIG_ID;
      url.search = new URLSearchParams({ client_id: clientId, redirect_uri: callbacks.facebook, state, response_type: 'code', config_id: loginConfigId, override_default_response_type: 'true' }).toString();
    } else if (provider === 'instagram') {
      // New Meta apps use Instagram API with Unified Login (Facebook Login for Business).
      // The configuration contains the granted permissions, so do not send a scope list.
      url = new URL('https://www.facebook.com/' + META_VERSION + '/dialog/oauth');
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: callbacks.instagram,
        response_type: 'code',
        config_id: instagramLoginConfigId,
        override_default_response_type: 'true',
        state,
      }).toString();
    } else if (provider === 'x') {
      url = new URL('https://twitter.com/i/oauth2/authorize');
      url.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: callbacks.x, scope: 'users.read tweet.read tweet.write offline.access', state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
    } else {
      url = new URL('https://www.tiktok.com/v2/auth/authorize/');
      const tiktokScopes = process.env.TIKTOK_DIRECT_POST_ENABLED === 'true'
        ? 'video.publish,video.upload'
        : 'video.upload';
      url.search = new URLSearchParams({ client_key: clientId, redirect_uri: callbacks.tiktok, response_type: 'code', scope: tiktokScopes, state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
    }
    return url.href;
  }
  async function complete(provider, code, state) {
    const stateData = await security.consumeState(provider, state);
    if (!stateData || !code) throw new HttpError(400, 'Authorization expired or failed its security check. Start the connection again.');
    const clientId = process.env[providerKeys[provider].id], secret = process.env[providerKeys[provider].secret];
    if (!configured(provider)) throw new HttpError(503, 'Provider credentials are not configured');
    if (provider === 'facebook') {
      const tokenResponse = await providerFetch('https://graph.facebook.com/' + META_VERSION + '/oauth/access_token?' + new URLSearchParams({
        client_id: clientId, client_secret: secret, redirect_uri: callbacks.facebook, code,
      }), { signal: AbortSignal.timeout(20000) });
      const tokenData = await safeJson(tokenResponse);
      if (!tokenResponse.ok || !tokenData.access_token) {
        throw metaApiError(tokenResponse, tokenData, 'Meta Facebook authorization-code exchange failed. Check the Facebook Login for Business configuration and exact callback URL.');
      }

      // User-token configurations can be exchanged for a longer-lived token.
      // System-user configurations may not support this exchange; keep the
      // valid token returned by the configured login flow in that case.
      let longToken = {};
      try {
        const longResponse = await providerFetch('https://graph.facebook.com/' + META_VERSION + '/oauth/access_token?' + new URLSearchParams({
          grant_type: 'fb_exchange_token', client_id: clientId, client_secret: secret, fb_exchange_token: tokenData.access_token,
        }), { signal: AbortSignal.timeout(15000) });
        longToken = await safeJson(longResponse);
      } catch { /* Keep the token from the successful login response. */ }
      const userToken = longToken.access_token || tokenData.access_token;

      // Page tasks are not consistently returned for every Login for Business
      // configuration. Do not reject a valid Page token solely because tasks is
      // omitted; the granted pages_manage_posts permission is checked by Meta
      // when publishing. Follow pagination so accounts beyond the first page work.
      let pages = [], next = 'https://graph.facebook.com/' + META_VERSION + '/me/accounts?fields=id,name,access_token,tasks&limit=100';
      for (let pageIndex = 0; next && pageIndex < 10; pageIndex++) {
        const batch = await profileFetch(next, userToken);
        pages.push(...(batch.data || []));
        next = batch.paging?.next || null;
      }
      const page = pages.find(p => p.id && p.access_token
        && (!Array.isArray(p.tasks) || p.tasks.length === 0 || p.tasks.some(task => ['CREATE_CONTENT', 'MANAGE'].includes(task))));
      if (!page) {
        throw new Error('Facebook login succeeded, but Meta returned no Page that this account can publish to. Configure this Facebook Login for Business flow with a USER access token and pages_show_list, pages_read_engagement and pages_manage_posts; add your Facebook Page as an asset and give your profile CREATE_CONTENT or MANAGE access, then reconnect.');
      }
      await set('facebook', 'access_token_enc', security.encrypt(page.access_token));
      await set('facebook', 'account_id', String(page.id));
      await set('facebook', 'account_name', String(page.name || 'Facebook Page'));
      const expiresIn = longToken.expires_in || tokenData.expires_in;
      await set('facebook', 'expires_at', expiresIn ? new Date(Date.now() + Number(expiresIn) * 1000).toISOString() : '');
      await set('facebook', 'user_token_enc', security.encrypt(userToken));
      await set('facebook', 'token_type', String(longToken.access_token ? 'long_lived_user' : (tokenData.token_type || 'provider_issued')));
      if (await get('facebook', 'auto_post_enabled') == null) await set('facebook', 'auto_post_enabled', 'true');
      return { connected: true, account_name: page.name };
    }
    if (provider === 'instagram') {
      if (stateData.mode !== 'unified') {
        throw new Error('This Instagram connection was started with an unsupported login mode. Start the connection again.');
      }
      // Unified Login exchanges the authorization code with Meta Graph and returns
      // the Instagram assets assigned to the business integration configuration.
      const tokenResponse = await providerFetch('https://graph.facebook.com/' + META_VERSION + '/oauth/access_token?' + new URLSearchParams({
        client_id: clientId,
        client_secret: secret,
        redirect_uri: callbacks.instagram,
        code,
      }), { signal: AbortSignal.timeout(20000) });
      const tokenData = await safeJson(tokenResponse);
      if (!tokenResponse.ok || !tokenData.access_token) {
        throw metaApiError(tokenResponse, tokenData, 'Meta Unified Login token exchange failed. Verify the Meta app credentials and exact Instagram callback URL.');
      }
      let assigned;
      try {
        // The assigned-accounts edge is documented without query parameters.
        // Fetch the Instagram profile separately so account discovery does not
        // depend on Meta returning username in the edge response.
        assigned = await profileFetch(
          'https://graph.facebook.com/' + META_VERSION + '/me/assigned_instagram_accounts',
          tokenData.access_token,
        );
      } catch (error) {
        throw new Error('Meta sign-in completed, but Instagram account access failed: ' + error.message + '. Check that the Instagram-only configuration uses a System-user access token, grants business_management and instagram_basic, and shares your existing Instagram Professional account as an asset. A Facebook Page and ad account are not required for Instagram.');
      }
      const accountRef = (assigned.data || []).find(item => item.id);
      if (!accountRef) {
        throw new Error('Meta sign-in completed, but no Instagram Professional account was returned. In Facebook Login for Business > Configurations, edit the Instagram-only configuration and choose System-user access token (the User access token option cannot attach business assets). Share your existing Instagram Professional account as the required asset; do not create or select a Facebook Page or ad account. Grant business_management, instagram_basic and instagram_content_publish, confirm the Instagram account belongs to the same Business Portfolio, then reconnect. A Facebook Page is not required for Instagram.');
      }
      let account = accountRef;
      if (!account.username) {
        try {
          account = await profileFetch(
            'https://graph.facebook.com/' + META_VERSION + '/' + encodeURIComponent(accountRef.id) + '?fields=id,username',
            tokenData.access_token,
          );
        } catch (error) {
          throw new Error('Meta shared your Instagram account, but the profile could not be read: ' + error.message + '. Check instagram_basic access for this configuration.');
        }
      }
      await set('instagram', 'access_token_enc', security.encrypt(tokenData.access_token));
      await set('instagram', 'account_id', String(account.id));
      await set('instagram', 'account_name', String(account.username || 'Instagram Professional account'));
      await set('instagram', 'api_host', 'https://graph.facebook.com');
      await set('instagram', 'auth_mode', 'unified');
      await set('instagram', 'expires_at', tokenData.expires_in ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString() : '');
      if (await get('instagram', 'auto_post_enabled') == null) await set('instagram', 'auto_post_enabled', 'true');
      return { connected: true, account_name: account.username || null };
    }
    if (provider === 'x') {
      const tokenData = await exchange('https://api.x.com/2/oauth2/token', {
        grant_type: 'authorization_code', code, redirect_uri: callbacks.x, code_verifier: stateData.verifier, client_id: clientId,
      }, { Authorization: 'Basic ' + Buffer.from(clientId + ':' + secret).toString('base64') });
      const data = await profileFetch('https://api.x.com/2/users/me?user.fields=name,username', tokenData.access_token);
      const user = data.data || {};
      await saveTokens('x', tokenData, { id: user.id, name: user.username || user.name });
      if (await get('x', 'auto_post_enabled') == null) await set('x', 'auto_post_enabled', 'true');
      return { connected: true, account_name: user.username || user.name };
    }
    const tokenData = await exchange('https://open.tiktokapis.com/v2/oauth/token/', {
      client_key: clientId, client_secret: secret, code, grant_type: 'authorization_code', redirect_uri: callbacks.tiktok, code_verifier: stateData.verifier,
    });
    const token = tokenData.data || tokenData;
    const grantedScopes = String(token.scope || '').split(/[ ,]+/).filter(Boolean);
    if (!grantedScopes.some(scope => ['video.upload', 'video.publish'].includes(scope))) {
      throw new Error('TikTok authorization completed, but TikTok did not grant video.upload or video.publish. In the TikTok Developer Portal, enable the Content Posting API permission for this app, apply the changes, add your account as a Sandbox target user when testing in Sandbox, and reconnect while approving the requested permission.');
    }
    if (!token.open_id) throw new Error('TikTok did not return an account ID. Reconnect and approve the TikTok authorization request again.');
    // The OAuth token response already contains open_id. Do not make the
    // optional user.info.basic profile permission a prerequisite for connecting.
    // This also avoids requesting fields (such as username) that require the
    // separate user.info.profile permission.
    await saveTokens('tiktok', token, { id: token.open_id, name: 'TikTok creator' });
    await set('tiktok', 'granted_scopes', grantedScopes.join(' '));
    await set('tiktok', 'client_key_hash', tiktokClientKeyHash(clientId));
    return { connected: true, account_name: 'TikTok creator' };
  }
  async function status(provider, refreshAttempted = false) {
    const [token, accountId, name, expires, refreshToken, autoPost, grantedScopes] = await Promise.all(['access_token_enc','account_id','account_name','expires_at','refresh_token_enc','auto_post_enabled','granted_scopes'].map(k => get(provider, k)));
    const isExpired = Boolean(expires && new Date(expires).getTime() <= Date.now());
    const savedTikTokClientKeyHash = provider === 'tiktok' ? await get('tiktok', 'client_key_hash') : null;
    const currentTikTokClientKeyHash = provider === 'tiktok' ? tiktokClientKeyHash(process.env.TIKTOK_CLIENT_KEY) : null;
    const tiktokReconnectRequired = provider === 'tiktok' && Boolean(token) && Boolean(savedTikTokClientKeyHash && currentTikTokClientKeyHash && savedTikTokClientKeyHash !== currentTikTokClientKeyHash);
    if (isExpired && refreshToken && !refreshAttempted && ['x','tiktok'].includes(provider) && !tiktokReconnectRequired) {
      try { await accessToken(provider); return status(provider, true); } catch { /* Keep the expired state visible; reconnect remains available. */ }
    }
    const lastError = await get(provider, 'last_error');
    return {
      platform: provider,
      configured: configured(provider),
      connected: Boolean(token && accountId && !isExpired && !tiktokReconnectRequired),
      expired: Boolean(token && isExpired),
      ...(provider === 'tiktok' ? { reconnect_required: tiktokReconnectRequired } : {}),
      account_name: name || null,
      callback_url: callbacks[provider],
      auto_post_enabled: autoPost === 'true',
      granted_scopes: provider === 'tiktok' ? String(grantedScopes || '').split(/[ ,]+/).filter(Boolean) : [],
      last_error: tiktokReconnectRequired ? tiktokClientKeyReconnectMessage : lastError || null,
    };
  }
  async function accessToken(provider) {
    const encrypted = await get(provider, 'access_token_enc');
    if (!encrypted) throw new HttpError(409, provider + ' is not connected. Connect the account first.');
    if (provider === 'tiktok') {
      const [savedClientKeyHash, currentClientKeyHash] = await Promise.all([get('tiktok', 'client_key_hash'), Promise.resolve(tiktokClientKeyHash(process.env.TIKTOK_CLIENT_KEY))]);
      if (savedClientKeyHash && currentClientKeyHash && savedClientKeyHash !== currentClientKeyHash) {
        throw new HttpError(409, tiktokClientKeyReconnectMessage);
      }
    }
    let expires = await get(provider, 'expires_at');
    if (expires && new Date(expires).getTime() <= Date.now()) {
      const refreshEnc = await get(provider, 'refresh_token_enc');
      if (!refreshEnc || !['x','tiktok'].includes(provider)) throw new HttpError(409, provider + ' access has expired. Reconnect the account.');
      const refreshToken = security.decrypt(refreshEnc);
      const body = provider === 'x'
        ? { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: process.env.X_CLIENT_ID }
        : { client_key: process.env.TIKTOK_CLIENT_KEY, client_secret: process.env.TIKTOK_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: refreshToken };
      const refreshed = provider === 'x'
        ? await exchange('https://api.x.com/2/oauth2/token', body, { Authorization: 'Basic ' + Buffer.from(process.env.X_CLIENT_ID + ':' + process.env.X_CLIENT_SECRET).toString('base64') })
        : await exchange('https://open.tiktokapis.com/v2/oauth/token/', body);
      const data = refreshed.data || refreshed;
      await set(provider, 'access_token_enc', security.encrypt(data.access_token));
      if (data.refresh_token) await set(provider, 'refresh_token_enc', security.encrypt(data.refresh_token));
      expires = new Date(Date.now() + Number(data.expires_in || 0) * 1000).toISOString();
      await set(provider, 'expires_at', expires);
      return data.access_token;
    }
    return security.decrypt(encrypted);
  }
  async function setAutoPost(provider, enabled) {
    if (!['facebook', 'instagram', 'x'].includes(provider)) throw new HttpError(404, 'Automatic posting is not available for this provider.');
    if (typeof enabled !== 'boolean') throw new HttpError(422, 'enabled must be true or false');
    if (enabled) {
      const current = await status(provider);
      if (!current.connected) throw new HttpError(409, 'Connect a valid ' + provider + ' account before enabling automatic posting.');
    }
    await set(provider, 'auto_post_enabled', enabled ? 'true' : 'false');
    return status(provider);
  }
  async function disconnect(provider) { if (!providerKeys[provider]) throw new HttpError(404, 'Unknown social provider'); await remove(provider); return { disconnected: true }; }

  async function creatorInfo() {
    const token = await accessToken('tiktok');
    const response = await providerFetch('https://open.tiktokapis.com/v2/post/publish/creator_info/query/', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' },
      body: '{}', signal: AbortSignal.timeout(15000),
    });
    const data = await safeJson(response);
    if (!response.ok || hasTikTokApiError(data)) throw tiktokApiError(response, data, 'TikTok creator settings could not be retrieved');
    return data.data || {};
  }
  async function publishStatus(provider, providerPostId) {
    if (provider !== 'tiktok' || !providerPostId) throw new HttpError(400, 'No asynchronous provider receipt is available for this post.');
    const token = await accessToken(provider);
    const response = await providerFetch('https://open.tiktokapis.com/v2/post/publish/status/fetch/', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ publish_id: providerPostId }), signal: AbortSignal.timeout(15000),
    });
    const data = await safeJson(response);
    if (!response.ok || hasTikTokApiError(data)) throw tiktokApiError(response, data, 'TikTok publication status could not be retrieved');
    const status = data.data?.status || 'PROCESSING';
    return { status, detail: data.data?.fail_reason || null, url: data.data?.share_url || null, published: status === 'PUBLISH_COMPLETE', failed: status === 'FAILED' };
  }
  async function publish(provider, { caption, mediaUrl, linkUrl, title, description, privacyLevel, mediaType, autoAddMusic = false, allowComments = false, allowDuet = false, allowStitch = false, brandContent = false, brandOrganic = false, isAigc = false, consent = false }) {
    const token = await accessToken(provider);
    const text = String(caption || '').trim().slice(0, provider === 'x' ? 280 : provider === 'tiktok' ? 4000 : 2200);
    if (provider === 'facebook') {
      const pageId = await get('facebook', 'account_id');
      const isVideo = /\.mp4(?:$|\?)/i.test(String(mediaUrl || ''));
      const body = new URLSearchParams({ [isVideo ? 'description' : 'message']: text, access_token: token });
      if (isVideo) body.set('file_url', validMedia(mediaUrl));
      else if (linkUrl) body.set('link', linkUrl);
      const endpoint = isVideo ? 'videos' : 'feed';
      const response = await providerFetch('https://graph.facebook.com/' + META_VERSION + '/' + pageId + '/' + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(30000) });
      const data = await safeJson(response); if (!response.ok || data.error) throw metaApiError(response, data, 'Facebook Page publishing failed');
      return { id: data.id, url: 'https://www.facebook.com/' + data.id.replace('_','/posts/'), media_type: isVideo ? 'video' : 'link' };
    }
    if (provider === 'instagram') {
      const igId = await get('instagram', 'account_id');
      const media = validMedia(mediaUrl);
      if (!media) throw new HttpError(422, 'Instagram publishing requires a public HTTPS image or video URL.');
      const isVideo = /\.(mp4|mov)(?:$|\?)/i.test(media);
      const igHost = await instagramApiHost();
      const create = await providerFetch(igHost + '/' + META_VERSION + '/' + igId + '/media', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ caption: text, ...(isVideo ? { media_type: 'REELS', video_url: media } : { image_url: media }), access_token: token }), signal: AbortSignal.timeout(30000) });
      const container = await safeJson(create); if (!create.ok || container.error || !container.id) throw metaApiError(create, container, 'Instagram media container creation failed');
      if (isVideo) {
        let ready = false;
        for (let i=0;i<12;i++) { await new Promise(resolve => setTimeout(resolve, 5000)); const check = await safeJson(await providerFetch(igHost + '/' + META_VERSION + '/' + container.id + '?fields=status_code', { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10000) })); if (check.status_code === 'FINISHED') { ready = true; break; } if (check.status_code === 'ERROR') throw new Error('Instagram could not process the video asset'); }
        if (!ready) throw new Error('Instagram video processing is still pending. Retry after a short wait.');
      }
      const publishResponse = await providerFetch(igHost + '/' + META_VERSION + '/' + igId + '/media_publish', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ creation_id: container.id, access_token: token }), signal: AbortSignal.timeout(30000) });
      const published = await safeJson(publishResponse); if (!publishResponse.ok || published.error || !published.id) throw metaApiError(publishResponse, published, 'Instagram publish failed');
      return { id: published.id, url: 'https://www.instagram.com/' };
    }
    if (provider === 'x') {
      const response = await providerFetch('https://api.x.com/2/tweets', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(20000) });
      const data = await safeJson(response);
      if (!response.ok || data.errors?.length || !data.data?.id) {
        throw xApiError(response, data, 'X rejected the post. Check the X app project, user-context authorization, tweet.write scope and account posting eligibility.');
      }
      return { id: data.data.id, url: 'https://x.com/i/web/status/' + data.data.id };
    }
    if (provider === 'tiktok') {
      const media = validMedia(mediaUrl);
      if (!media) throw new HttpError(422, 'TikTok publishing requires a public HTTPS image or video URL.');
      if (consent !== true) throw new HttpError(422, 'Confirm that you have permission to share this media and its article text with TikTok.');
      const scopes = String(await get('tiktok', 'granted_scopes') || '').split(/[ ,]+/).filter(Boolean);
      const directPost = scopes.includes('video.publish');
      const canUpload = scopes.includes('video.upload');
      if (!directPost && !canUpload) throw new HttpError(403, 'Reconnect TikTok after granting video.upload, or request video.publish approval for Direct Post.');
      const isPhoto = mediaType === 'photo';
      if (directPost) {
        const creator = await creatorInfo();
        const allowedPrivacy = Array.isArray(creator.privacy_level_options) ? creator.privacy_level_options : [];
        if (!privacyLevel || !allowedPrivacy.includes(privacyLevel)) throw new HttpError(422, 'Choose one of the privacy options returned by TikTok before publishing.');
        const postInfo = isPhoto
          ? { title: cleanTikTokCopy(title || text).slice(0, 90), description: cleanTikTokCopy(description || text).slice(0, 4000), privacy_level: privacyLevel, auto_add_music: autoAddMusic === true, disable_comment: !allowComments || Boolean(creator.comment_disabled), brand_content_toggle: brandContent === true, brand_organic_toggle: brandOrganic === true }
          : { title: cleanTikTokCopy(text).slice(0, 2200), privacy_level: privacyLevel, disable_comment: !allowComments || Boolean(creator.comment_disabled), disable_duet: !allowDuet || Boolean(creator.duet_disabled), disable_stitch: !allowStitch || Boolean(creator.stitch_disabled), brand_content_toggle: brandContent === true, brand_organic_toggle: brandOrganic === true, is_aigc: isAigc === true };
        const endpoint = isPhoto
          ? 'https://open.tiktokapis.com/v2/post/publish/content/init/'
          : 'https://open.tiktokapis.com/v2/post/publish/video/init/';
        const payload = isPhoto
          ? { post_info: postInfo, source_info: { source: 'PULL_FROM_URL', photo_images: [media], photo_cover_index: 0 }, post_mode: 'DIRECT_POST', media_type: 'PHOTO', is_aigc: isAigc === true }
          : { post_info: postInfo, source_info: { source: 'PULL_FROM_URL', video_url: media } };
        const response = await providerFetch(endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(30000) });
        const data = await safeJson(response);
        if (!response.ok || hasTikTokApiError(data)) {
          const error = tiktokApiError(response, data, 'TikTok Direct Post initialization failed');
          // An unaudited client cannot use Direct Post for this account. If the
          // user also granted video.upload, fall through to the inbox upload
          // flow so they can finish publishing inside TikTok.
          if (!shouldFallbackToTikTokInbox(error, canUpload)) throw error;
        } else {
          return { id: data.data?.publish_id || null, url: null, pending: true, mode: 'direct', message: 'TikTok accepted the post. It may take a few minutes to process; check the publishing status.' };
        }
      }
      const postInfo = isPhoto ? { title: cleanTikTokCopy(title || text).slice(0, 90), description: cleanTikTokCopy(description || text).slice(0, 4000) } : { title: cleanTikTokCopy(title || text).slice(0, 2200) };
      const endpoint = isPhoto
        ? 'https://open.tiktokapis.com/v2/post/publish/content/init/'
        : 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/';
      const payload = isPhoto
        ? { post_info: postInfo, source_info: { source: 'PULL_FROM_URL', photo_images: [media], photo_cover_index: 0 }, post_mode: 'MEDIA_UPLOAD', media_type: 'PHOTO', is_aigc: isAigc === true }
        : { source_info: { source: 'PULL_FROM_URL', video_url: media } };
      const response = await providerFetch(endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(30000) });
      const data = await safeJson(response); if (!response.ok || hasTikTokApiError(data)) throw tiktokApiError(response, data, 'TikTok inbox upload initialization failed');
      return { id: data.data?.publish_id || null, url: null, pending: true, mode: 'inbox', message: 'Content sent to your TikTok inbox. Open the TikTok notification to review, edit and finish publishing.' };
    }
    throw new HttpError(404, 'Unsupported social platform');
  }
  return { start, complete, status, setAutoPost, disconnect, publish, publishStatus, creatorInfo, callbacks };
}
