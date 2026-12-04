import { HttpError } from '../lib/validate.js';
import { config } from '../config.js';
import { validateTikTokPublishOptions } from '../services/tiktok-compliance.js';

const isCloudinaryAssetPath = (pathname, cloudName) => {
  const parts = String(pathname || '').split('/');
  return parts[1] === cloudName && ['image', 'video'].includes(parts[2]) && parts[3] === 'upload' && parts.length > 4;
};

export function socialPublishFailureStatus(error) {
  const providerStatus = Number(error?.providerHttpStatus);
  return Number.isInteger(providerStatus) && providerStatus >= 400 && providerStatus < 500 ? providerStatus : 502;
}

export async function persistSocialPublishFailure({ db, social, auth, ctx, row, message, providerDetails = {} }) {
  const operations = [
    ['post status', () => db.query("UPDATE social_posts SET status='draft',last_error=$1,updated_at=$2 WHERE id=$3", [message, new Date().toISOString(), row.id])],
    ['publish event', () => social.recordEvent(row.id, 'publish_failed', { status: 'draft' }, { platform: row.platform, error: message, ...providerDetails })],
    ['audit event', () => auth.audit(ctx, 'publish_failed', 'social_post', row.id, { platform: row.platform, error: message, ...providerDetails })],
  ];
  const results = await Promise.allSettled(operations.map(([, run]) => run()));
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.error('Social publish failure could not be persisted:', {
        operation: operations[index][0],
        post_id: row.id,
        platform: row.platform,
        error: String(result.reason?.message || result.reason || 'Unknown persistence error').slice(0, 300),
      });
    }
  });
  return results.every(result => result.status === 'fulfilled');
}

export function tiktokMediaDeliveryUrl(mediaUrl, postId, { siteUrl = config.siteUrl, cloudName = config.storage.cloudinary.cloudName } = {}) {
  let media;
  try { media = new URL(String(mediaUrl || '')); } catch { throw new HttpError(422, 'TikTok media must use a valid public HTTPS URL.'); }
  if (media.protocol !== 'https:' || media.username || media.password) throw new HttpError(422, 'TikTok media must use a valid public HTTPS URL.');
  if (media.hostname.toLowerCase() !== 'res.cloudinary.com') return media.href;
  if (!cloudName || !media.pathname.startsWith('/' + cloudName + '/') || !isCloudinaryAssetPath(media.pathname, cloudName)) {
    throw new HttpError(422, 'This Cloudinary asset does not match the portfolio storage configuration.');
  }
  return siteUrl.replace(/\/+$/, '') + '/api/social/posts/' + encodeURIComponent(postId) + '/tiktok-media';
}

async function readTikTokMedia(response, maxBytes = 20 * 1024 * 1024) {
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > maxBytes) throw new HttpError(413, 'TikTok media exceeds the 20 MB transfer limit.');
  if (!response.body) throw new HttpError(502, 'Cloudinary returned an empty media response.');
  const reader = response.body.getReader();
  const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); throw new HttpError(413, 'TikTok media exceeds the 20 MB transfer limit.'); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, size);
}

const redirect = location => ({ __raw: true, status: 302, headers: { Location: location, 'Cache-Control': 'no-store', 'Content-Length': '0' }, body: '' });
const providers = ['facebook', 'instagram', 'x', 'tiktok'];

export function socialIntegrationRoutes(app, { oauth, social, auth, db }) {
  for (const provider of providers) {
    app.get('/api/integrations/' + provider + '/connect', { auth: 'articles' }, async () => redirect(await oauth.start(provider)));
    app.get('/api/integrations/' + provider + '/callback', async ctx => {
      const saveOAuthError = async message => {
        await db.query(
          'INSERT INTO site_settings (key,value,updated_at) VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value=$2,updated_at=$3',
          ['social_oauth_' + provider + '_last_error', String(message).slice(0, 700), new Date().toISOString()],
        );
      };
      if (ctx.query.error) {
        const message = String(ctx.query.error_description || ctx.query.error).replace(/[\u0000-\u001f]/g, ' ').slice(0, 700);
        await saveOAuthError(message);
        console.error(provider + ' OAuth denied:', message);
        return redirect('/admin/#/social');
      }
      try {
        if (!ctx.query.code || !ctx.query.state) throw new HttpError(400, 'Missing authorization code or state');
        const result = await oauth.complete(provider, ctx.query.code, ctx.query.state);
        await db.query('DELETE FROM site_settings WHERE key=$1', ['social_oauth_' + provider + '_last_error']);
        return redirect('/admin/#/social');
      } catch (error) {
        const reason = String(error.message || 'Provider authorization failed').replace(/[\u0000-\u001f]/g, ' ').slice(0, 700);
        console.error(provider + ' OAuth callback failed:', reason);
        await saveOAuthError(reason);
        return redirect('/admin/#/social');
      }
    });
    app.get('/api/integrations/' + provider + '/status', { auth: 'articles' }, () => oauth.status(provider));
    app.post('/api/integrations/' + provider + '/disconnect', { auth: 'articles' }, async ctx => {
      const result = await oauth.disconnect(provider);
      await auth.audit(ctx, 'disconnect', 'social_account', null, { platform: provider });
      return result;
    });
  }

  app.post('/api/integrations/:provider/auto-post', { auth: 'articles' }, async ctx => {
    const result = await oauth.setAutoPost(ctx.params.provider, ctx.body?.enabled);
    await auth.audit(ctx, result.auto_post_enabled ? 'enable_auto_post' : 'pause_auto_post', 'social_account', null, { platform: ctx.params.provider });
    return result;
  });

  app.get('/api/social/calendar', { auth: 'articles' }, async ctx => social.calendar({ from: ctx.query.from, to: ctx.query.to }));
  app.get('/api/social/posts/:id/history', { auth: 'articles' }, async ctx => ({ events: await social.history(ctx.params.id) }));
  app.get('/api/social/connections', { auth: 'articles' }, async () => ({ connections: await social.connections() }));
  // TikTok requires PULL_FROM_URL assets to be hosted on a verified domain.
  // Serve configured Cloudinary assets from the portfolio origin instead of exposing
  // Cloudinary's shared delivery domain to TikTok's URL ownership check.
  app.get('/api/social/posts/:id/tiktok-media', async ctx => {
    const row = (await db.query('SELECT s.media_url,a.featured_image_url FROM social_posts s JOIN articles a ON a.id=s.article_id WHERE s.id=$1 AND s.platform=$2', [ctx.params.id, 'tiktok'])).rows[0];
    if (!row) throw new HttpError(404, 'TikTok media not found.');
    const mediaUrl = row.media_url || row.featured_image_url;
    let source;
    try { source = new URL(String(mediaUrl || '')); } catch { throw new HttpError(404, 'TikTok media URL is unavailable.'); }
    const cloudName = config.storage.cloudinary.cloudName;
    if (source.protocol !== 'https:' || source.hostname.toLowerCase() !== 'res.cloudinary.com' || !cloudName || !source.pathname.startsWith('/' + cloudName + '/') || !isCloudinaryAssetPath(source.pathname, cloudName)) {
      throw new HttpError(404, 'This TikTok media proxy only serves assets from the configured Cloudinary account.');
    }
    const response = await fetch(source.href, { redirect: 'error', headers: { Accept: 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm' }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new HttpError(502, 'Cloudinary could not deliver the TikTok media.');
    const contentType = String(response.headers.get('content-type') || '').split(';')[0].toLowerCase();
    const image = source.pathname.split('/')[2] === 'image';
    const allowedTypes = image ? ['image/jpeg', 'image/png', 'image/webp'] : ['video/mp4', 'video/quicktime', 'video/webm'];
    if (!allowedTypes.includes(contentType)) throw new HttpError(415, 'Cloudinary returned an unsupported TikTok media format.');
    const body = await readTikTokMedia(response);
    return { __raw: true, status: 200, headers: { 'Content-Type': contentType, 'Content-Length': String(body.length), 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' }, body };
  });
  app.get('/api/integrations/tiktok/creator-info', { auth: 'articles' }, async () => oauth.creatorInfo());
  app.get('/api/social/posts/:id/status', { auth: 'articles' }, async ctx => {
    const row = (await db.query('SELECT id,platform,status,provider_post_id FROM social_posts WHERE id=$1', [ctx.params.id])).rows[0];
    if (!row) throw new HttpError(404, 'Social post not found');
    if (row.platform !== 'tiktok' || row.status !== 'publishing' || !row.provider_post_id) return { status: row.status, checked: false };
    const result = await oauth.publishStatus('tiktok', row.provider_post_id);
    if (result.published) {
      await db.query("UPDATE social_posts SET status='published',published_url=$1,last_error=NULL,published_at=$2,updated_at=$2 WHERE id=$3", [result.url || null, new Date().toISOString(), row.id]);
      await social.recordEvent(row.id, 'published', { status: 'published', published_at: new Date().toISOString() }, { platform: 'tiktok', provider_status: result.status, published_url: result.url || null });
      await auth.audit(ctx, 'publish_confirmed', 'social_post', row.id, { platform: 'tiktok', provider_status: result.status });
      return { status: 'published', checked: true, published_url: result.url || null };
    }
    if (result.failed) {
      const error = String(result.detail || 'TikTok could not publish this video').slice(0, 1000);
      await db.query("UPDATE social_posts SET status='draft',last_error=$1,updated_at=$2 WHERE id=$3", [error, new Date().toISOString(), row.id]);
      await social.recordEvent(row.id, 'publish_failed', { status: 'draft' }, { platform: 'tiktok', error });
      return { status: 'draft', checked: true, error };
    }
    await social.recordEvent(row.id, 'provider_status', { status: 'publishing' }, { platform: 'tiktok', provider_post_id: row.provider_post_id, provider_status: result.status, message: 'TikTok is still processing this video.' });
    return { status: 'publishing', checked: true, provider_status: result.status, message: 'TikTok is still processing this video.' };
  });
  app.post('/api/social/posts/:id/publish', { auth: 'articles' }, async ctx => {
    const row = (await db.query('SELECT s.id,s.article_id,s.platform,s.caption,s.link_url,s.media_url,s.status,a.title AS article_title,a.excerpt AS article_excerpt,a.featured_image_url FROM social_posts s JOIN articles a ON a.id=s.article_id WHERE s.id=$1', [ctx.params.id])).rows[0];
    if (!row) throw new HttpError(404, 'Social draft not found');
    if (row.platform === 'linkedin') throw new HttpError(400, 'Use the LinkedIn publish/retry action for LinkedIn posts.');
    if (!['draft','approved','failed'].includes(row.status)) throw new HttpError(409, 'This post is already being processed or cannot be published from its current status.');
    const connection = await oauth.status(row.platform);
    if (!connection.connected) throw new HttpError(409, row.platform + ' is not connected or its access has expired. Connect the account before publishing.');
    if (row.platform === 'tiktok') {
      if (ctx.body?.consent !== true) throw new HttpError(422, 'Confirm that you have permission to share this image or video and its article text with TikTok.');
      if (!['photo', 'video'].includes(ctx.body?.media_type)) throw new HttpError(422, 'Choose whether this TikTok post contains a photo or video.');
      const scopes = connection.granted_scopes || [];
      if (!scopes.includes('video.publish') && !scopes.includes('video.upload')) {
        throw new HttpError(403, 'Your TikTok authorization does not include video.upload or video.publish. Reconnect after enabling the appropriate Content Posting API scope.');
      }
      if (scopes.includes('video.publish')) {
        const creator = await oauth.creatorInfo();
        validateTikTokPublishOptions(creator, ctx.body || {});
      }
    }
    const claimed = await db.query("UPDATE social_posts SET status='publishing',last_error=NULL,updated_at=$1 WHERE id=$2 AND status IN ('draft','approved','failed') RETURNING id", [new Date().toISOString(), row.id]);
    if (!claimed.rowCount) throw new HttpError(409, 'This post is already being processed or is not approved.');
    try {
      await social.recordEvent(row.id, 'publishing_started', { status: 'publishing' }, { platform: row.platform, mode: 'manual' });
      const mediaUrl = row.platform === 'tiktok'
        ? tiktokMediaDeliveryUrl(row.media_url || row.featured_image_url, row.id)
        : row.media_url || row.featured_image_url;
      const result = await oauth.publish(row.platform, {
        caption: row.caption,
        title: row.platform === 'tiktok' ? String(ctx.body?.title ?? row.article_excerpt ?? row.article_title) : undefined,
        description: row.platform === 'tiktok' ? String(ctx.body?.description ?? row.caption) : undefined,
        mediaUrl,
        linkUrl: row.link_url,
        privacyLevel: ctx.body?.privacy_level,
        mediaType: ctx.body?.media_type,
        autoAddMusic: ctx.body?.auto_add_music === true,
        allowComments: ctx.body?.allow_comments === true,
        allowDuet: ctx.body?.allow_duet === true,
        allowStitch: ctx.body?.allow_stitch === true,
        brandContent: ctx.body?.brand_content === true,
        brandOrganic: ctx.body?.brand_organic === true,
        isAigc: ctx.body?.is_aigc === true,
        consent: ctx.body?.consent === true,
      });
      if (result.pending) {
        await db.query("UPDATE social_posts SET status='publishing',provider_post_id=$1,published_url=NULL,last_error=$2,updated_at=$3 WHERE id=$4", [result.id || null, result.message || 'Provider is processing this post.', new Date().toISOString(), row.id]);
        await social.recordEvent(row.id, 'provider_receipt', { status: 'publishing' }, { platform: row.platform, provider_post_id: result.id || null, message: result.message || null });
        await auth.audit(ctx, 'publish_started', 'social_post', row.id, { platform: row.platform, provider_id: result.id });
        return { status: 'publishing', pending: true, mode: result.mode || null, message: result.message };
      }
      await db.query("UPDATE social_posts SET status='published',provider_post_id=$1,published_url=$2,last_error=NULL,published_at=$3,updated_at=$3 WHERE id=$4", [result.id || null, result.url || null, new Date().toISOString(), row.id]);
      await social.recordEvent(row.id, 'published', { status: 'published', published_at: new Date().toISOString() }, { platform: row.platform, provider_post_id: result.id || null, published_url: result.url || null });
      await auth.audit(ctx, 'publish', 'social_post', row.id, { platform: row.platform, provider_id: result.id });
      return { status: 'published', published_url: result.url || null };
    } catch (error) {
      const providerDetails = error.providerCode || error.providerSubcode || error.providerTraceId || error.providerLogId || error.providerHttpStatus ? {
        ...(error.providerCode ? { provider_code: error.providerCode } : {}),
        ...(error.providerSubcode ? { provider_subcode: error.providerSubcode } : {}),
        ...(error.providerType ? { provider_type: error.providerType } : {}),
        ...(error.providerTraceId ? { provider_trace_id: error.providerTraceId } : {}),
        ...(error.providerLogId ? { provider_log_id: error.providerLogId } : {}),
        ...(error.providerHttpStatus ? { provider_http_status: error.providerHttpStatus } : {}),
      } : {};
      const diagnostic = Object.keys(providerDetails).length
        ? ' [' + row.platform.toUpperCase() + (providerDetails.provider_code ? '; code ' + providerDetails.provider_code : '') + (providerDetails.provider_subcode ? '; subcode ' + providerDetails.provider_subcode : '') + (providerDetails.provider_trace_id ? '; trace ' + providerDetails.provider_trace_id : '') + (providerDetails.provider_log_id ? '; log ID ' + providerDetails.provider_log_id : '') + (providerDetails.provider_http_status ? '; HTTP ' + providerDetails.provider_http_status : '') + ']'
        : '';
      const message = (String(error.message || 'Social publishing failed') + diagnostic).slice(0, 1000);
      await persistSocialPublishFailure({ db, social, auth, ctx, row, message, providerDetails });
      throw new HttpError(socialPublishFailureStatus(error), message);
    }
  });
}
