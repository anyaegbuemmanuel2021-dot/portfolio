import { randomUUID } from 'node:crypto';
import { HttpError } from '../lib/validate.js';
import { config } from '../config.js';

const now = () => new Date().toISOString();
const platforms = ['facebook', 'instagram', 'linkedin', 'x', 'tiktok'];
const outboxPlatforms = ['facebook', 'instagram', 'linkedin', 'x', 'tiktok'];
const clean = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const firstImage = html => { const match = String(html || '').match(/<img\b[^>]*?src=["']([^"']+)["']/i); return match ? match[1] : null; };
const tags = value => (Array.isArray(value) ? value : []).map(t => String(t.name || t).replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).slice(0, 5).map(t => '#' + t).join(' ');
const xWeightedLength = value => String(value || '').replace(/https?:\/\/[^\s<>()]+/gi, 'x'.repeat(23)).split('').reduce((total, char) => total + (char.codePointAt(0) > 0x7f ? 2 : 1), 0);
const truncateXText = (value, limit) => {
  let result = '', used = 0;
  for (const char of Array.from(String(value || ''))) {
    const weight = char.codePointAt(0) > 0x7f ? 2 : 1;
    if (used + weight > limit) break;
    result += char;
    used += weight;
  }
  return result.trimEnd();
};
function fitXCaption(caption, linkUrl) {
  const url = String(linkUrl || '').trim();
  const linkLine = url ? 'Read the full article: ' + url : '';
  const body = String(caption || '')
    .replace(/https?:\/\/[^\s<>()]+/gi, '')
    .replace(/read the full article:?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!linkLine) return truncateXText(body, 280);
  const available = Math.max(0, 280 - xWeightedLength(linkLine) - 2);
  const safeBody = truncateXText(body, available);
  return safeBody ? safeBody + '\n\n' + linkLine : linkLine;
}

function xArticleCaption(title, excerpt, url) {
  const linkLine = 'Read the full article: ' + url;
  const suffix = '\n\n\n\n' + linkLine;
  const safeTitle = truncateXText(title, Math.max(0, 280 - xWeightedLength(suffix)));
  const prefix = safeTitle ? safeTitle + '\n\n' : '';
  const safeExcerpt = truncateXText(excerpt, Math.max(0, 280 - xWeightedLength(prefix + '\n\n' + linkLine)));
  return [safeTitle, safeExcerpt, linkLine].filter(Boolean).join('\n\n');
}

function captionFor(platform, article, url) {
  const title = clean(article.title);
  const excerpt = clean(article.excerpt || article.content_html || '').slice(0, 420);
  const hashtags = tags(article.tags);
  if (platform === 'x') return xArticleCaption(title, excerpt, url);
  if (platform === 'linkedin') return [title, excerpt, 'Read the full article: ' + url, hashtags].filter(Boolean).join('\n\n');
  if (platform === 'instagram') return [title, excerpt, 'Read the full article through the link in bio or story:', url, hashtags || '#WebDevelopment #ProfessionalGrowth'].filter(Boolean).join('\n\n');
  if (platform === 'tiktok') return [title, excerpt].filter(Boolean).join('\n\n').slice(0, 4000);
  return [title, excerpt, 'Read the full article:', url, hashtags].filter(Boolean).join('\n\n');
}

export function socialService(db, { linkedin, oauth } = {}) {
  const recordEvent = async (postId, eventType, snapshot = {}, details = {}) => {
    await db.query(
      'INSERT INTO social_post_events (id,social_post_id,event_type,status,scheduled_at,published_at,details_json,occurred_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [randomUUID(), postId, eventType, snapshot.status || null, snapshot.scheduled_at || null, snapshot.published_at || null, JSON.stringify(details), now()],
    );
  };

  async function enqueueArticle(articleId) {
    const article = (await db.query("SELECT id,title,slug,excerpt,content_html,COALESCE(featured_image_url,(SELECT ai.url FROM article_images ai WHERE ai.article_id=articles.id ORDER BY ai.sort_order ASC LIMIT 1)) AS featured_image_url,canonical_url,status FROM articles WHERE id = $1", [articleId])).rows[0];
    if (!article || article.status !== 'published') return [];
    const url = config.siteUrl.replace(/\/+$/, '') + '/articles/' + encodeURIComponent(article.slug);
    const tagRows = (await db.query('SELECT t.name FROM article_tags t JOIN article_tag_assignments x ON x.tag_id=t.id WHERE x.article_id=$1 ORDER BY t.name', [articleId])).rows;
    article.tags = tagRows;
    const created = [];
    for (const platform of outboxPlatforms) {
      const id = randomUUID(), t = now();
      const result = await db.query(
        'INSERT INTO social_posts (id,article_id,platform,caption,link_url,media_url,media_kind,audio_status,status,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10) ON CONFLICT (article_id,platform) DO NOTHING',
        [id, articleId, platform, captionFor(platform, article, url), url, platform === 'tiktok' ? article.featured_image_url : null, platform === 'tiktok' ? 'photo' : 'video_required', 'needs_licensed_audio', 'draft', t]
      );
      if (result.rowCount) created.push({ id, platform });
    }
    return created;
  }

  async function connections() {
    const descriptions = {
      facebook: { permissions: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'], note: 'Connect your Facebook Page. New articles can publish automatically after connection; you can pause automatic posting at any time.' },
      instagram: { permissions: ['instagram_basic', 'instagram_content_publish', 'business_management'], note: 'Connect your Instagram Professional account. New articles with a public featured image can publish automatically; a Facebook Page link is not required.' },
      x: { permissions: ['users.read', 'tweet.read', 'tweet.write', 'offline.access'], note: 'Connect your X account using OAuth 2.0 with PKCE. New article posts can publish automatically after connection.' },
      tiktok: { permissions: ['user.info.basic', 'video.publish', 'video.upload'], note: 'Article drafts use the featured image as a TikTok photo, the article excerpt as the photo title, and the article text as its description without external links or promotional calls to action. Inbox uploads still need the creator to finish publishing inside TikTok.' },
    };
    const rows = [];
    for (const platform of ['facebook', 'instagram', 'linkedin', 'x', 'tiktok']) {
      if (platform === 'linkedin') {
        let li = { connected: false, configured: false };
        try { if (linkedin) li = await linkedin.status(); }
        catch { li = { connected: false, configured: Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET), unavailable: true }; }
        rows.push({ platform, configured: li.configured, connected: li.connected, auto_post_enabled: Boolean(li.auto_post_enabled), unavailable: Boolean(li.unavailable), missing: li.configured ? (li.connected ? [] : ['Complete LinkedIn authorization']) : ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'], permissions: ['w_member_social', 'openid', 'profile'], note: 'Personal LinkedIn profile publishing. New articles publish automatically when enabled.', account_name: li.member_name || null, callback_url: li.callback_url });
      } else {
        let status = { platform, configured: false, connected: false };
        try { if (oauth) status = await oauth.status(platform); }
        catch { status = { platform, configured: Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET && (platform === 'facebook' ? process.env.META_FACEBOOK_LOGIN_CONFIG_ID : platform === 'instagram' ? (process.env.META_INSTAGRAM_LOGIN_CONFIG_ID || process.env.META_LOGIN_CONFIG_ID) : true) || platform === 'x' && process.env.X_CLIENT_ID && process.env.X_CLIENT_SECRET || platform === 'tiktok' && process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET), connected: false, unavailable: true }; }
        const d = descriptions[platform];
        rows.push({ ...status, missing: !status.configured ? [platform === 'facebook' ? 'META_APP_ID / META_APP_SECRET / META_FACEBOOK_LOGIN_CONFIG_ID' : platform === 'instagram' ? 'META_APP_ID / META_APP_SECRET / META_INSTAGRAM_LOGIN_CONFIG_ID' : platform === 'x' ? 'X_CLIENT_ID / X_CLIENT_SECRET' : 'TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET'] : (status.connected ? [] : ['Complete account authorization']), permissions: d.permissions, note: d.note });
      }
    }
    return rows;
  }

  async function publishLinkedinArticle(articleId, { force = false } = {}) {
    if (!linkedin) return { skipped: true, reason: 'LinkedIn integration unavailable' };
    const connection = await linkedin.status();
    if (!connection.connected || (!force && !connection.auto_post_enabled)) return { skipped: true, reason: 'LinkedIn automatic posting is disabled or the account is disconnected' };
    const post = (await db.query("SELECT s.id,s.caption,s.status,s.scheduled_at,s.link_url,a.title AS article_title,a.excerpt AS article_excerpt,a.content_html AS article_content_html,COALESCE(a.featured_image_url,(SELECT ai.url FROM article_images ai WHERE ai.article_id=a.id ORDER BY ai.sort_order ASC LIMIT 1)) AS article_image FROM social_posts s JOIN articles a ON a.id=s.article_id WHERE s.article_id=$1 AND s.platform='linkedin'", [articleId])).rows[0];
    if (!post || post.scheduled_at || ['published', 'publishing'].includes(post.status)) return { skipped: true, reason: post?.scheduled_at ? 'LinkedIn post is scheduled for later' : 'No eligible LinkedIn outbox item' };
    const claim = await db.query("UPDATE social_posts SET status='publishing',last_error=NULL,updated_at=$1 WHERE id=$2 AND status IN ('draft','approved','failed') RETURNING id", [now(), post.id]);
    if (!claim.rowCount) return { skipped: true, reason: 'LinkedIn post is already being processed' };
    try {
      await recordEvent(post.id, 'publishing_started', { status: 'publishing' }, { platform: 'linkedin', mode: 'automatic' });
      const result = await linkedin.publishPost(post.caption, { source: post.link_url, title: post.article_title, description: post.article_excerpt || post.article_title, image: post.article_image || firstImage(post.article_content_html) });
      const warning = result.thumbnail_warning || null;
      await db.query("UPDATE social_posts SET status='published',published_url=$1,last_error=$2,published_at=$3,updated_at=$3 WHERE id=$4", [result.published_url, warning, now(), post.id]);
      await recordEvent(post.id, 'published', { status: 'published', published_at: now() }, { platform: 'linkedin', provider_post_id: result.post_urn || null, published_url: result.published_url || null, warning });
      return { status: 'published', published_url: result.published_url, post_urn: result.post_urn, ...(warning ? { warning } : {}) };
    } catch (error) {
      const message = String(error.message || 'LinkedIn publishing failed').slice(0, 1000);
      await db.query("UPDATE social_posts SET status='draft',last_error=$1,updated_at=$2 WHERE id=$3", [message, now(), post.id]);
      await recordEvent(post.id, 'publish_failed', { status: 'draft' }, { platform: 'linkedin', error: message });
      return { status: 'draft', error: message };
    }
  }

  async function publishOAuthArticle(platform, articleId) {
    if (!oauth) return { skipped: true, reason: 'Social OAuth integration unavailable' };
    const connection = await oauth.status(platform);
    if (!connection.connected || !connection.auto_post_enabled) return { skipped: true, reason: 'Automatic posting is paused or the account is disconnected' };
    const post = (await db.query(
      "SELECT s.id,s.caption,s.status,s.scheduled_at,s.link_url,s.media_url,a.featured_image_url,COALESCE((SELECT ai.url FROM article_images ai WHERE ai.article_id=a.id ORDER BY ai.sort_order ASC LIMIT 1),NULL) AS article_image FROM social_posts s JOIN articles a ON a.id=s.article_id WHERE s.article_id=$1 AND s.platform=$2",
      [articleId, platform],
    )).rows[0];
    if (!post || post.scheduled_at || ['published', 'publishing', 'paused'].includes(post.status)) return { skipped: true, reason: post?.scheduled_at ? 'Social post is scheduled for later' : 'No eligible social outbox item' };
    const mediaUrl = post.media_url || post.featured_image_url || post.article_image || null;
    if (platform === 'instagram' && !mediaUrl) {
      const message = 'Instagram auto-publishing requires a public featured image or video on the article.';
      await db.query("UPDATE social_posts SET status='draft',last_error=$1,updated_at=$2 WHERE id=$3", [message, now(), post.id]);
      await recordEvent(post.id, 'publish_failed', { status: 'draft' }, { platform, error: message });
      return { status: 'draft', error: message };
    }
    const claim = await db.query("UPDATE social_posts SET status='publishing',last_error=NULL,updated_at=$1 WHERE id=$2 AND status IN ('draft','failed') RETURNING id", [now(), post.id]);
    if (!claim.rowCount) return { skipped: true, reason: 'Social post is already being processed or is not a draft' };
    try {
      await recordEvent(post.id, 'publishing_started', { status: 'publishing' }, { platform, mode: 'automatic' });
      const result = await oauth.publish(platform, { caption: platform === 'x' ? fitXCaption(post.caption, post.link_url) : post.caption, mediaUrl, linkUrl: post.link_url });
      await db.query("UPDATE social_posts SET status='published',provider_post_id=$1,published_url=$2,last_error=NULL,published_at=$3,updated_at=$3 WHERE id=$4", [result.id || null, result.url || null, now(), post.id]);
      await recordEvent(post.id, 'published', { status: 'published', published_at: now() }, { platform, provider_post_id: result.id || null, published_url: result.url || null });
      return { status: 'published', published_url: result.url || null, provider_id: result.id || null };
    } catch (error) {
      const providerDetails = {
        ...(error.providerHttpStatus ? { provider_http_status: Number(error.providerHttpStatus) } : {}),
        ...(error.providerCode ? { provider_code: String(error.providerCode).slice(0, 160) } : {}),
        ...(error.providerSubcode ? { provider_subcode: String(error.providerSubcode).slice(0, 160) } : {}),
        ...(error.providerType ? { provider_type: String(error.providerType).slice(0, 160) } : {}),
        ...(error.providerTraceId ? { provider_trace_id: String(error.providerTraceId).slice(0, 160) } : {}),
        ...(error.providerLogId ? { provider_log_id: String(error.providerLogId).slice(0, 160) } : {}),
      };
      const diagnostic = Object.keys(providerDetails).length
        ? ' [' + platform.toUpperCase() + (providerDetails.provider_http_status ? ' HTTP ' + providerDetails.provider_http_status : '') + (providerDetails.provider_code ? '; code ' + providerDetails.provider_code : '') + (providerDetails.provider_log_id ? '; log ID ' + providerDetails.provider_log_id : '') + ']'
        : '';
      const message = (String(error.message || (platform + ' publishing failed')) + diagnostic).slice(0, 1000);
      console.error('Automatic ' + platform + ' article publishing failed:', message, providerDetails);
      await db.query("UPDATE social_posts SET status='draft',last_error=$1,updated_at=$2 WHERE id=$3", [message, now(), post.id]);
      await recordEvent(post.id, 'publish_failed', { status: 'draft' }, { platform, error: message, mode: 'automatic', ...providerDetails });
      return { status: 'draft', error: message };
    }
  }

  async function publishArticle(articleId) {
    await enqueueArticle(articleId);
    const results = {};
    for (const platform of ['facebook', 'instagram', 'x']) results[platform] = await publishOAuthArticle(platform, articleId);
    results.linkedin = await publishLinkedinArticle(articleId);
    results.tiktok = { skipped: true, reason: 'TikTok posting requires a creator-confirmed publishing step' };
    return results;
  }

  return {
    async recordEvent(id, eventType, snapshot = {}, details = {}) { return recordEvent(id, eventType, snapshot, details); },
    async history(id) {
      const exists = (await db.query('SELECT id FROM social_posts WHERE id=$1', [id])).rows[0];
      if (!exists) throw new HttpError(404, 'Social post not found');
      const rows = (await db.query('SELECT id,event_type,status,scheduled_at,published_at,details_json,occurred_at FROM social_post_events WHERE social_post_id=$1 ORDER BY occurred_at DESC LIMIT 100', [id])).rows;
      return rows.map(row => ({ ...row, details: (() => { try { return JSON.parse(row.details_json || '{}'); } catch { return {}; } })() }));
    },
    connections,
    async enqueueArticle(articleId) { return enqueueArticle(articleId); },
    async publishArticle(articleId) { return publishArticle(articleId); },
    async publishLinkedinArticle(articleId) { return publishLinkedinArticle(articleId); },
    async retryLinkedin(id) {
      const post = (await db.query('SELECT id,article_id,platform,status,scheduled_at FROM social_posts WHERE id=$1', [id])).rows[0];
      if (!post || post.platform !== 'linkedin') throw new HttpError(404, 'LinkedIn post not found');
      if (post.status === 'published') return { status: 'published', skipped: true };
      return publishLinkedinArticle(post.article_id, { force: true });
    },
    async syncPublishedArticles() {
      const rows = (await db.query("SELECT a.id FROM articles a WHERE a.status='published' ORDER BY a.published_at DESC LIMIT 100")).rows;
      let count = 0;
      for (const row of rows) count += (await enqueueArticle(row.id)).length;
      return count;
    },
    async list({ status, platform, q, from, to, page = 1, limit = 50 } = {}) {
      const where = [], params = [];
      if (status === 'scheduled') {
        where.push("s.status='approved' AND s.scheduled_at IS NOT NULL");
      } else if (status) {
        if (!['draft', 'approved', 'publishing', 'published', 'failed', 'paused'].includes(status)) throw new HttpError(422, 'Unsupported social post status');
        params.push(status);
        where.push('s.status=$' + params.length);
      }
      if (platform) { if (!platforms.includes(platform)) throw new HttpError(422, 'Unsupported social platform'); params.push(platform); where.push('s.platform=$' + params.length); }
      if (q) { params.push('%' + String(q).trim().slice(0, 200).toLowerCase() + '%'); where.push('(LOWER(s.caption) LIKE $' + params.length + ' OR LOWER(a.title) LIKE $' + params.length + ')'); }
      if (from) { params.push(from); where.push('DATE(s.created_at) >= DATE($' + params.length + ')'); }
      if (to) { params.push(to); where.push('DATE(s.created_at) <= DATE($' + params.length + ')'); }
      const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
      const total = Number((await db.query('SELECT COUNT(*) AS count FROM social_posts s JOIN articles a ON a.id=s.article_id' + clause, params)).rows[0]?.count || 0);
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
      const offset = (safePage - 1) * safeLimit;
      const sql = 'SELECT s.*,a.title AS article_title,a.slug AS article_slug,COALESCE(a.featured_image_url,(SELECT ai.url FROM article_images ai WHERE ai.article_id=a.id ORDER BY ai.sort_order ASC LIMIT 1)) AS featured_image_url FROM social_posts s JOIN articles a ON a.id=s.article_id' + clause + ' ORDER BY s.created_at DESC LIMIT ' + safeLimit + ' OFFSET ' + offset;
      const rows = (await db.query(sql, params)).rows;
      return { rows, total, page: safePage, limit: safeLimit, pages: Math.ceil(total / safeLimit) };
    },
    async update(id, input) {
      const current = (await db.query('SELECT id,article_id,platform,status,scheduled_at FROM social_posts WHERE id=$1', [id])).rows[0];
      if (!current) throw new HttpError(404, 'Social post not found');
      const allowed = {};
      if (input.caption !== undefined) {
        const caption = String(input.caption).trim();
        if (!caption || caption.length > 5000) throw new HttpError(422, 'Caption must be between 1 and 5000 characters');
        allowed.caption = caption;
      }
      if (input.media_url !== undefined) {
        const media = String(input.media_url || '').trim();
        if (media && !/^https:\/\//i.test(media)) throw new HttpError(422, 'Social media URL must use HTTPS');
        allowed.media_url = media || null;
      }
      if (input.status !== undefined) {
        if (!['draft','approved','paused'].includes(input.status)) throw new HttpError(422, 'Status can only be draft, approved or paused');
        allowed.status = input.status;
      }
      if (input.status !== undefined && input.status !== 'approved' && current.scheduled_at) allowed.scheduled_at = null;
      if (input.scheduled_at !== undefined) {
        if (current.platform === 'tiktok' && input.scheduled_at) throw new HttpError(422, 'TikTok cannot be scheduled for unattended publishing. Prepare and confirm each post inside TikTok.');
        if (input.scheduled_at == null || input.scheduled_at === '') {
          allowed.scheduled_at = null;
        } else {
          const scheduled = new Date(input.scheduled_at);
          if (!Number.isFinite(scheduled.getTime())) throw new HttpError(422, 'Provide a valid scheduled date and time.');
          if (scheduled.getTime() <= Date.now()) throw new HttpError(422, 'Choose a scheduled time in the future.');
          const nextStatus = allowed.status || current.status;
          if (nextStatus !== 'approved') throw new HttpError(409, 'Approve this social post before scheduling it.');
          const connection = current.platform === 'linkedin' ? await linkedin?.status() : await oauth?.status(current.platform);
          if (!connection?.connected) throw new HttpError(409, 'Connect ' + current.platform + ' before scheduling this post.');
          allowed.scheduled_at = scheduled.toISOString();
          const timezone = String(input.schedule_timezone || 'Africa/Lagos').trim();
          try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); }
          catch { throw new HttpError(422, 'Choose a valid time zone.'); }
          allowed.schedule_timezone = timezone;
        }
      }
      const keys = Object.keys(allowed);
      if (!keys.length) throw new HttpError(422, 'No supported fields supplied');
      const result = await db.query(`UPDATE social_posts SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')},updated_at=$${keys.length+1} WHERE id=$${keys.length+2} RETURNING id`, [...keys.map(k=>allowed[k]),now(),id]);
      if (!result.rowCount) throw new HttpError(404, 'Social post not found');
      const updated = (await db.query('SELECT * FROM social_posts WHERE id=$1',[id])).rows[0];
      if (allowed.scheduled_at !== undefined) {
        const eventType = allowed.scheduled_at ? (current.scheduled_at ? 'rescheduled' : 'scheduled') : (current.scheduled_at ? 'schedule_cancelled' : null);
        if (eventType) await recordEvent(id, eventType, updated, { previous_scheduled_at: current.scheduled_at || null, timezone: updated.schedule_timezone || null });
      }
      if (allowed.status !== undefined && allowed.status !== current.status) await recordEvent(id, 'status_changed', updated, { previous_status: current.status });
      return updated;
    },
    async queueAllDrafts({ ids } = {}) {
      const selectedIds = ids === undefined ? null : [...new Set((Array.isArray(ids) ? ids : []).map(id => String(id).trim()).filter(Boolean))].slice(0, 250);
      if (ids !== undefined && !selectedIds.length) throw new HttpError(422, 'Select at least one draft to publish.');
      const sql = "SELECT id,platform,status FROM social_posts WHERE status IN ('draft','approved') AND scheduled_at IS NULL" + (selectedIds ? ' AND id = ANY($1)' : '') + ' ORDER BY created_at ASC';
      const posts = (await db.query(sql, selectedIds ? [selectedIds] : [])).rows;
      const connectionState = {};
      for (const platform of ['facebook', 'instagram', 'linkedin', 'x']) {
        try {
          const connection = platform === 'linkedin' ? await linkedin?.status() : await oauth?.status(platform);
          connectionState[platform] = Boolean(connection?.connected);
        } catch {
          connectionState[platform] = false;
        }
      }
      const queuedByPlatform = {};
      const skippedByPlatform = {};
      const results = [];
      const scheduledAt = now();
      for (const post of posts) {
        const platform = post.platform;
        let reason = '';
        if (platform === 'tiktok') {
          reason = 'TikTok requires creator-confirmed publishing; publish this post from its individual TikTok review controls.';
        } else if (!connectionState[platform]) {
          reason = platform + ' is not connected or its authorization has expired. Connect it before publishing.';
        }
        if (reason) {
          skippedByPlatform[platform] = (skippedByPlatform[platform] || 0) + 1;
          results.push({ id: post.id, platform, status: 'skipped', reason });
          continue;
        }
        const claim = await db.query(
          "UPDATE social_posts SET status='approved',scheduled_at=$1,schedule_timezone=$2,updated_at=$1 WHERE id=$3 AND status IN ('draft','approved') AND scheduled_at IS NULL RETURNING id",
          [scheduledAt, 'Africa/Lagos', post.id],
        );
        if (!claim.rowCount) {
          results.push({ id: post.id, platform, status: 'skipped', reason: 'This post changed while the bulk publishing action was running.' });
          continue;
        }
        await recordEvent(post.id, 'scheduled', { status: 'approved', scheduled_at: scheduledAt }, {
          platform, mode: 'bulk_publish', timezone: 'Africa/Lagos', source_status: post.status,
        });
        queuedByPlatform[platform] = (queuedByPlatform[platform] || 0) + 1;
        results.push({ id: post.id, platform, status: 'queued', scheduled_at: scheduledAt });
      }
      return {
        queued: results.filter(item => item.status === 'queued').length,
        skipped: results.filter(item => item.status === 'skipped').length,
        queued_by_platform: queuedByPlatform,
        skipped_by_platform: skippedByPlatform,
        results,
        has_more: false,
      };
    },
    async publishDuePosts({ limit = 10 } = {}) {
      const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 25);
      const due = (await db.query(
        "SELECT s.id,s.platform,s.caption,s.link_url,s.media_url,s.scheduled_at,a.title AS article_title,a.excerpt AS article_excerpt,a.content_html AS article_content_html,COALESCE(a.featured_image_url,(SELECT ai.url FROM article_images ai WHERE ai.article_id=a.id ORDER BY ai.sort_order ASC LIMIT 1)) AS article_image FROM social_posts s JOIN articles a ON a.id=s.article_id WHERE s.status='approved' AND s.scheduled_at IS NOT NULL AND s.scheduled_at <= $1 AND s.platform IN ('facebook','instagram','linkedin','x') ORDER BY s.scheduled_at ASC LIMIT " + safeLimit,
        [now()],
      )).rows;
      const results = [];
      for (const post of due) {
        const claimed = await db.query(
          "UPDATE social_posts SET status='publishing',scheduled_at=NULL,last_error=NULL,last_attempt_at=$1,publish_attempts=COALESCE(publish_attempts,0)+1,updated_at=$1 WHERE id=$2 AND status='approved' AND scheduled_at IS NOT NULL AND scheduled_at <= $1 RETURNING id",
          [now(), post.id],
        );
        if (!claimed.rowCount) continue;
        try {
          await recordEvent(post.id, 'publishing_started', { status: 'publishing', scheduled_at: post.scheduled_at || null }, { platform: post.platform, scheduled_at: post.scheduled_at || null });
          let result;
          if (post.platform === 'linkedin') {
            const connection = await linkedin?.status();
            if (!connection?.connected) throw new Error('LinkedIn is disconnected or its access token has expired. Reconnect it before retrying this scheduled post.');
            result = await linkedin.publishPost(post.caption, {
              source: post.link_url, title: post.article_title,
              description: post.article_excerpt || post.article_title,
              image: post.article_image || firstImage(post.article_content_html),
            });
            await db.query("UPDATE social_posts SET status='published',provider_post_id=$1,published_url=$2,last_error=$3,published_at=$4,updated_at=$4 WHERE id=$5",
              [result.post_urn || null, result.published_url || null, result.thumbnail_warning || null, now(), post.id]);
          } else {
            const connection = await oauth?.status(post.platform);
            if (!connection?.connected) throw new Error(post.platform + ' is disconnected or its authorization has expired. Reconnect it before retrying this scheduled post.');
            const mediaUrl = post.media_url || post.article_image || firstImage(post.article_content_html);
            result = await oauth.publish(post.platform, { caption: post.caption, mediaUrl, linkUrl: post.link_url });
            if (result.pending) throw new Error('This platform returned an asynchronous publishing receipt; scheduled publishing requires a confirmed completion before marking the post published.');
            await db.query("UPDATE social_posts SET status='published',provider_post_id=$1,published_url=$2,last_error=NULL,published_at=$3,updated_at=$3 WHERE id=$4",
              [result.id || null, result.url || null, now(), post.id]);
          }
          await recordEvent(post.id, 'published', { status: 'published', scheduled_at: post.scheduled_at || null, published_at: now() }, { platform: post.platform, provider_post_id: result.post_urn || result.id || null, published_url: result.published_url || result.url || null, scheduled_at: post.scheduled_at || null });
          results.push({ id: post.id, platform: post.platform, status: 'published' });
        } catch (error) {
          const message = String(error.message || 'Scheduled social publishing failed').slice(0, 1000);
          await db.query("UPDATE social_posts SET status='draft',last_error=$1,updated_at=$2 WHERE id=$3", [message, now(), post.id]);
          await recordEvent(post.id, 'publish_failed', { status: 'draft', scheduled_at: post.scheduled_at || null }, { platform: post.platform, error: message, scheduled_at: post.scheduled_at || null });
          results.push({ id: post.id, platform: post.platform, status: 'draft', error: message });
        }
      }
      return { processed: results.length, results };
    },
    async calendar({ from, to } = {}) {
      const start = new Date(from);
      const end = new Date(to);
      if (!from || !to || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
        throw new HttpError(422, 'Provide a valid calendar start and end date.');
      }
      const [postRows, articleRows, queuedRows] = await Promise.all([
        db.query(
          `SELECT s.id,s.article_id,s.platform,s.status,s.scheduled_at,s.published_url,s.last_error,
            COALESCE(s.scheduled_at,s.published_at,s.updated_at) AS event_at,
            a.title AS article_title,a.slug AS article_slug
           FROM social_posts s JOIN articles a ON a.id=s.article_id
           WHERE (s.scheduled_at >= $1 AND s.scheduled_at < $2 AND s.status='approved')
              OR (s.published_at >= $1 AND s.published_at < $2)
              OR (s.status IN ('failed','publishing') AND s.updated_at >= $1 AND s.updated_at < $2)
           ORDER BY event_at ASC`,
          [start.toISOString(), end.toISOString()],
        ),
        db.query(
          "SELECT id,title,slug,excerpt,publish_at FROM articles WHERE status = 'scheduled' AND publish_at >= $1 AND publish_at < $2 ORDER BY publish_at ASC",
          [start.toISOString(), end.toISOString()],
        ),
        db.query("SELECT COUNT(*) AS count FROM social_posts WHERE status IN ('draft','approved') AND scheduled_at IS NULL"),
      ]);
      const events = [
        ...postRows.rows.map(row => ({ ...row, type: 'post', status: row.scheduled_at && row.status === 'approved' ? 'scheduled' : row.status })),
        ...articleRows.rows.map(row => ({
          id: row.id, article_id: row.id, type: 'article', platform: 'article', status: 'scheduled',
          event_at: row.publish_at, article_title: row.title, article_slug: row.slug, excerpt: row.excerpt,
        })),
      ].sort((a, b) => new Date(a.event_at).getTime() - new Date(b.event_at).getTime());
      return { events, unscheduled_count: Number(queuedRows.rows[0]?.count || 0) };
    },
    async summary() {
      const rows = (await db.query("SELECT platform,CASE WHEN status='approved' AND scheduled_at IS NOT NULL THEN 'scheduled' ELSE status END AS status,COUNT(*) AS count FROM social_posts GROUP BY platform,CASE WHEN status='approved' AND scheduled_at IS NOT NULL THEN 'scheduled' ELSE status END ORDER BY platform,status")).rows;
      const connectionRows = await connections();
      let li = { connected: false, auto_post_enabled: false };
      try { if (linkedin) li = await linkedin.status(); }
      catch { li = { connected: false, auto_post_enabled: false, unavailable: true }; }
      const automaticPlatforms = connectionRows.filter(item => item.connected && item.auto_post_enabled).map(item => item.platform);
      return { platforms, rows, connections: connectionRows, linkedin: li, automatic_platforms: automaticPlatforms, automatic_delivery: automaticPlatforms.length > 0, note: 'Facebook, Instagram, LinkedIn and X can publish new articles automatically when connected and enabled. TikTok requires a creator-confirmed publishing step.' };
    }
  };
}
