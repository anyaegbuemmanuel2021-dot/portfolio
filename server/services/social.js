import { randomUUID } from 'node:crypto';
import { HttpError } from '../lib/validate.js';
import { config } from '../config.js';

const now = () => new Date().toISOString();
const platforms = ['facebook', 'instagram', 'linkedin', 'x', 'tiktok'];
const outboxPlatforms = ['facebook', 'instagram', 'linkedin', 'x', 'tiktok'];
const clean = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const firstImage = html => { const match = String(html || '').match(/<img\b[^>]*?src=["']([^"']+)["']/i); return match ? match[1] : null; };
const tags = value => (Array.isArray(value) ? value : []).map(t => String(t.name || t).replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).slice(0, 5).map(t => '#' + t).join(' ');

function captionFor(platform, article, url) {
  const title = clean(article.title);
  const excerpt = clean(article.excerpt || article.content_html || '').slice(0, 420);
  const hashtags = tags(article.tags);
  if (platform === 'linkedin') return [title, excerpt, 'Read the full article: ' + url, hashtags].filter(Boolean).join('\n\n');
  if (platform === 'instagram') return [title, excerpt, 'Read the full article through the link in bio or story:', url, hashtags || '#WebDevelopment #ProfessionalGrowth'].filter(Boolean).join('\n\n');
  return [title, excerpt, 'Read the full article:', url, hashtags].filter(Boolean).join('\n\n');
}

export function socialService(db, { linkedin, oauth } = {}) {
  async function enqueueArticle(articleId) {
    const article = (await db.query("SELECT id,title,slug,excerpt,content_html,featured_image_url,canonical_url,status FROM articles WHERE id = $1", [articleId])).rows[0];
    if (!article || article.status !== 'published') return [];
    const url = config.siteUrl.replace(/\/+$/, '') + '/articles/' + encodeURIComponent(article.slug);
    const tagRows = (await db.query('SELECT t.name FROM article_tags t JOIN article_tag_assignments x ON x.tag_id=t.id WHERE x.article_id=$1 ORDER BY t.name', [articleId])).rows;
    article.tags = tagRows;
    const created = [];
    for (const platform of outboxPlatforms) {
      const id = randomUUID(), t = now();
      const result = await db.query(
        'INSERT INTO social_posts (id,article_id,platform,caption,link_url,media_url,media_kind,audio_status,status,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,NULL,$6,$7,$8,$9,$9) ON CONFLICT (article_id,platform) DO NOTHING',
        [id, articleId, platform, captionFor(platform, article, url), url, 'video_required', 'needs_licensed_audio', 'draft', t]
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
      tiktok: { permissions: ['user.info.basic', 'video.publish', 'video.upload'], note: 'TikTok remains a creator-confirmed handoff. TikTok requires users to review the post, choose privacy and interaction settings, and expressly consent before each post; its guidelines also reject personal-only upload utilities.' },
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
    const post = (await db.query("SELECT s.id,s.caption,s.status,s.link_url,a.title AS article_title,a.excerpt AS article_excerpt,a.content_html AS article_content_html,COALESCE(a.featured_image_url,(SELECT ai.url FROM article_images ai WHERE ai.article_id=a.id ORDER BY ai.sort_order ASC LIMIT 1)) AS article_image FROM social_posts s JOIN articles a ON a.id=s.article_id WHERE s.article_id=$1 AND s.platform='linkedin'", [articleId])).rows[0];
    if (!post || ['published', 'publishing'].includes(post.status)) return { skipped: true, reason: 'No eligible LinkedIn outbox item' };
    const claim = await db.query("UPDATE social_posts SET status='publishing',last_error=NULL,updated_at=$1 WHERE id=$2 AND status IN ('draft','approved','failed') RETURNING id", [now(), post.id]);
    if (!claim.rowCount) return { skipped: true, reason: 'LinkedIn post is already being processed' };
    try {
      const result = await linkedin.publishPost(post.caption, { source: post.link_url, title: post.article_title, description: post.article_excerpt || post.article_title, image: post.article_image || firstImage(post.article_content_html) });
      const warning = result.thumbnail_warning || null;
      await db.query("UPDATE social_posts SET status='published',published_url=$1,last_error=$2,published_at=$3,updated_at=$3 WHERE id=$4", [result.published_url, warning, now(), post.id]);
      return { status: 'published', published_url: result.published_url, post_urn: result.post_urn, ...(warning ? { warning } : {}) };
    } catch (error) {
      await db.query("UPDATE social_posts SET status='failed',last_error=$1,updated_at=$2 WHERE id=$3", [String(error.message || 'LinkedIn publishing failed').slice(0, 1000), now(), post.id]);
      return { status: 'failed', error: String(error.message || 'LinkedIn publishing failed').slice(0, 1000) };
    }
  }

  async function publishOAuthArticle(platform, articleId) {
    if (!oauth) return { skipped: true, reason: 'Social OAuth integration unavailable' };
    const connection = await oauth.status(platform);
    if (!connection.connected || !connection.auto_post_enabled) return { skipped: true, reason: 'Automatic posting is paused or the account is disconnected' };
    const post = (await db.query(
      "SELECT s.id,s.caption,s.status,s.link_url,s.media_url,a.featured_image_url,COALESCE((SELECT ai.url FROM article_images ai WHERE ai.article_id=a.id ORDER BY ai.sort_order ASC LIMIT 1),NULL) AS article_image FROM social_posts s JOIN articles a ON a.id=s.article_id WHERE s.article_id=$1 AND s.platform=$2",
      [articleId, platform],
    )).rows[0];
    if (!post || ['published', 'publishing', 'paused'].includes(post.status)) return { skipped: true, reason: 'No eligible social outbox item' };
    const mediaUrl = post.media_url || post.featured_image_url || post.article_image || null;
    if (platform === 'instagram' && !mediaUrl) {
      const message = 'Instagram auto-publishing requires a public featured image or video on the article.';
      await db.query("UPDATE social_posts SET status='failed',last_error=$1,updated_at=$2 WHERE id=$3", [message, now(), post.id]);
      return { status: 'failed', error: message };
    }
    const claim = await db.query("UPDATE social_posts SET status='publishing',last_error=NULL,updated_at=$1 WHERE id=$2 AND status IN ('draft','failed') RETURNING id", [now(), post.id]);
    if (!claim.rowCount) return { skipped: true, reason: 'Social post is already being processed or is not a draft' };
    try {
      const result = await oauth.publish(platform, { caption: post.caption, mediaUrl, linkUrl: post.link_url });
      await db.query("UPDATE social_posts SET status='published',provider_post_id=$1,published_url=$2,last_error=NULL,published_at=$3,updated_at=$3 WHERE id=$4", [result.id || null, result.url || null, now(), post.id]);
      return { status: 'published', published_url: result.url || null, provider_id: result.id || null };
    } catch (error) {
      const message = String(error.message || (platform + ' publishing failed')).slice(0, 1000);
      await db.query("UPDATE social_posts SET status='failed',last_error=$1,updated_at=$2 WHERE id=$3", [message, now(), post.id]);
      return { status: 'failed', error: message };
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
    connections,
    async enqueueArticle(articleId) { return enqueueArticle(articleId); },
    async publishArticle(articleId) { return publishArticle(articleId); },
    async publishLinkedinArticle(articleId) { return publishLinkedinArticle(articleId); },
    async retryLinkedin(id) {
      const post = (await db.query('SELECT id,article_id,platform,status FROM social_posts WHERE id=$1', [id])).rows[0];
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
    async list({ status, platform, q, from, to, page = 1, limit = 20 } = {}) {
      const where = [], params = [];
      if (status) {
        if (!['draft', 'approved', 'publishing', 'published', 'failed', 'paused'].includes(status)) throw new HttpError(422, 'Unsupported social post status');
        params.push(status); where.push('s.status=$' + params.length);
      }
      if (platform) { if (!platforms.includes(platform)) throw new HttpError(422, 'Unsupported social platform'); params.push(platform); where.push('s.platform=$' + params.length); }
      if (q) { params.push('%' + String(q).trim().slice(0, 200).toLowerCase() + '%'); where.push('(LOWER(s.caption) LIKE $' + params.length + ' OR LOWER(a.title) LIKE $' + params.length + ')'); }
      if (from) { params.push(from); where.push('DATE(s.created_at) >= DATE($' + params.length + ')'); }
      if (to) { params.push(to); where.push('DATE(s.created_at) <= DATE($' + params.length + ')'); }
      const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
      const total = Number((await db.query('SELECT COUNT(*) AS count FROM social_posts s JOIN articles a ON a.id=s.article_id' + clause, params)).rows[0]?.count || 0);
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
      const queryParams = [...params, safeLimit, (safePage - 1) * safeLimit];
      const sql = 'SELECT s.*,a.title AS article_title,a.slug AS article_slug,a.featured_image_url FROM social_posts s JOIN articles a ON a.id=s.article_id' + clause + ' ORDER BY s.created_at DESC LIMIT $' + (queryParams.length - 1) + ' OFFSET $' + queryParams.length;
      const rows = (await db.query(sql, queryParams)).rows;
      return { rows, total, page: safePage, limit: safeLimit, pages: Math.ceil(total / safeLimit) };
    },
    async update(id, input) {
      const allowed = {};
      if (input.caption !== undefined) {
        const caption = String(input.caption).trim();
        if (!caption || caption.length > 5000) throw new HttpError(422, 'Caption must be between 1 and 5000 characters');
        allowed.caption = caption;
      }
      if (input.media_url !== undefined) {
        const media = String(input.media_url || '').trim();
        if (media && !/^https:\/\//i.test(media)) throw new HttpError(422, 'Social video URL must use HTTPS');
        allowed.media_url = media || null;
      }
      if (input.status !== undefined) {
        if (!['draft','approved','paused'].includes(input.status)) throw new HttpError(422, 'Status can only be draft, approved or paused');
        allowed.status = input.status;
      }
      const keys = Object.keys(allowed);
      if (!keys.length) throw new HttpError(422, 'No supported fields supplied');
      const result = await db.query(`UPDATE social_posts SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')},updated_at=$${keys.length+1} WHERE id=$${keys.length+2} RETURNING id`, [...keys.map(k=>allowed[k]),now(),id]);
      if (!result.rowCount) throw new HttpError(404, 'Social post not found');
      return (await db.query('SELECT * FROM social_posts WHERE id=$1',[id])).rows[0];
    },
    async summary() {
      const rows = (await db.query('SELECT platform,status,COUNT(*) AS count FROM social_posts GROUP BY platform,status ORDER BY platform,status')).rows;
      const connectionRows = await connections();
      let li = { connected: false, auto_post_enabled: false };
      try { if (linkedin) li = await linkedin.status(); }
      catch { li = { connected: false, auto_post_enabled: false, unavailable: true }; }
      const automaticPlatforms = connectionRows.filter(item => item.connected && item.auto_post_enabled).map(item => item.platform);
      return { platforms, rows, connections: connectionRows, linkedin: li, automatic_platforms: automaticPlatforms, automatic_delivery: automaticPlatforms.length > 0, note: 'Facebook, Instagram, LinkedIn and X can publish new articles automatically when connected and enabled. TikTok requires a creator-confirmed publishing step.' };
    }
  };
}
 + params.length);
      }
      if (platform) { if (!platforms.includes(platform)) throw new HttpError(422, 'Unsupported social platform'); params.push(platform); where.push('s.platform=
    async update(id, input) {
      const allowed = {};
      if (input.caption !== undefined) {
        const caption = String(input.caption).trim();
        if (!caption || caption.length > 5000) throw new HttpError(422, 'Caption must be between 1 and 5000 characters');
        allowed.caption = caption;
      }
      if (input.media_url !== undefined) {
        const media = String(input.media_url || '').trim();
        if (media && !/^https:\/\//i.test(media)) throw new HttpError(422, 'Social video URL must use HTTPS');
        allowed.media_url = media || null;
      }
      if (input.status !== undefined) {
        if (!['draft','approved','paused'].includes(input.status)) throw new HttpError(422, 'Status can only be draft, approved or paused');
        allowed.status = input.status;
      }
      const keys = Object.keys(allowed);
      if (!keys.length) throw new HttpError(422, 'No supported fields supplied');
      const result = await db.query(`UPDATE social_posts SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')},updated_at=$${keys.length+1} WHERE id=$${keys.length+2} RETURNING id`, [...keys.map(k=>allowed[k]),now(),id]);
      if (!result.rowCount) throw new HttpError(404, 'Social post not found');
      return (await db.query('SELECT * FROM social_posts WHERE id=$1',[id])).rows[0];
    },
    async summary() {
      const rows = (await db.query('SELECT platform,status,COUNT(*) AS count FROM social_posts GROUP BY platform,status ORDER BY platform,status')).rows;
      const connectionRows = await connections();
      let li = { connected: false, auto_post_enabled: false };
      try { if (linkedin) li = await linkedin.status(); }
      catch { li = { connected: false, auto_post_enabled: false, unavailable: true }; }
      const automaticPlatforms = connectionRows.filter(item => item.connected && item.auto_post_enabled).map(item => item.platform);
      return { platforms, rows, connections: connectionRows, linkedin: li, automatic_platforms: automaticPlatforms, automatic_delivery: automaticPlatforms.length > 0, note: 'Facebook, Instagram, LinkedIn and X can publish new articles automatically when connected and enabled. TikTok requires a creator-confirmed publishing step.' };
    }
  };
}
 + params.length); }
      if (q) { params.push('%' + String(q).trim().slice(0, 200).toLowerCase() + '%'); where.push('(LOWER(s.caption) LIKE 
    async update(id, input) {
      const allowed = {};
      if (input.caption !== undefined) {
        const caption = String(input.caption).trim();
        if (!caption || caption.length > 5000) throw new HttpError(422, 'Caption must be between 1 and 5000 characters');
        allowed.caption = caption;
      }
      if (input.media_url !== undefined) {
        const media = String(input.media_url || '').trim();
        if (media && !/^https:\/\//i.test(media)) throw new HttpError(422, 'Social video URL must use HTTPS');
        allowed.media_url = media || null;
      }
      if (input.status !== undefined) {
        if (!['draft','approved','paused'].includes(input.status)) throw new HttpError(422, 'Status can only be draft, approved or paused');
        allowed.status = input.status;
      }
      const keys = Object.keys(allowed);
      if (!keys.length) throw new HttpError(422, 'No supported fields supplied');
      const result = await db.query(`UPDATE social_posts SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')},updated_at=$${keys.length+1} WHERE id=$${keys.length+2} RETURNING id`, [...keys.map(k=>allowed[k]),now(),id]);
      if (!result.rowCount) throw new HttpError(404, 'Social post not found');
      return (await db.query('SELECT * FROM social_posts WHERE id=$1',[id])).rows[0];
    },
    async summary() {
      const rows = (await db.query('SELECT platform,status,COUNT(*) AS count FROM social_posts GROUP BY platform,status ORDER BY platform,status')).rows;
      const connectionRows = await connections();
      let li = { connected: false, auto_post_enabled: false };
      try { if (linkedin) li = await linkedin.status(); }
      catch { li = { connected: false, auto_post_enabled: false, unavailable: true }; }
      const automaticPlatforms = connectionRows.filter(item => item.connected && item.auto_post_enabled).map(item => item.platform);
      return { platforms, rows, connections: connectionRows, linkedin: li, automatic_platforms: automaticPlatforms, automatic_delivery: automaticPlatforms.length > 0, note: 'Facebook, Instagram, LinkedIn and X can publish new articles automatically when connected and enabled. TikTok requires a creator-confirmed publishing step.' };
    }
  };
}
 + params.length + ' OR LOWER(a.title) LIKE 
    async update(id, input) {
      const allowed = {};
      if (input.caption !== undefined) {
        const caption = String(input.caption).trim();
        if (!caption || caption.length > 5000) throw new HttpError(422, 'Caption must be between 1 and 5000 characters');
        allowed.caption = caption;
      }
      if (input.media_url !== undefined) {
        const media = String(input.media_url || '').trim();
        if (media && !/^https:\/\//i.test(media)) throw new HttpError(422, 'Social video URL must use HTTPS');
        allowed.media_url = media || null;
      }
      if (input.status !== undefined) {
        if (!['draft','approved','paused'].includes(input.status)) throw new HttpError(422, 'Status can only be draft, approved or paused');
        allowed.status = input.status;
      }
      const keys = Object.keys(allowed);
      if (!keys.length) throw new HttpError(422, 'No supported fields supplied');
      const result = await db.query(`UPDATE social_posts SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')},updated_at=$${keys.length+1} WHERE id=$${keys.length+2} RETURNING id`, [...keys.map(k=>allowed[k]),now(),id]);
      if (!result.rowCount) throw new HttpError(404, 'Social post not found');
      return (await db.query('SELECT * FROM social_posts WHERE id=$1',[id])).rows[0];
    },
    async summary() {
      const rows = (await db.query('SELECT platform,status,COUNT(*) AS count FROM social_posts GROUP BY platform,status ORDER BY platform,status')).rows;
      const connectionRows = await connections();
      let li = { connected: false, auto_post_enabled: false };
      try { if (linkedin) li = await linkedin.status(); }
      catch { li = { connected: false, auto_post_enabled: false, unavailable: true }; }
      const automaticPlatforms = connectionRows.filter(item => item.connected && item.auto_post_enabled).map(item => item.platform);
      return { platforms, rows, connections: connectionRows, linkedin: li, automatic_platforms: automaticPlatforms, automatic_delivery: automaticPlatforms.length > 0, note: 'Facebook, Instagram, LinkedIn and X can publish new articles automatically when connected and enabled. TikTok requires a creator-confirmed publishing step.' };
    }
  };
}
 + params.length + ')'); }
      if (from) { params.push(from); where.push('DATE(s.created_at) >= DATE(
    async update(id, input) {
      const allowed = {};
      if (input.caption !== undefined) {
        const caption = String(input.caption).trim();
        if (!caption || caption.length > 5000) throw new HttpError(422, 'Caption must be between 1 and 5000 characters');
        allowed.caption = caption;
      }
      if (input.media_url !== undefined) {
        const media = String(input.media_url || '').trim();
        if (media && !/^https:\/\//i.test(media)) throw new HttpError(422, 'Social video URL must use HTTPS');
        allowed.media_url = media || null;
      }
      if (input.status !== undefined) {
        if (!['draft','approved','paused'].includes(input.status)) throw new HttpError(422, 'Status can only be draft, approved or paused');
        allowed.status = input.status;
      }
      const keys = Object.keys(allowed);
      if (!keys.length) throw new HttpError(422, 'No supported fields supplied');
      const result = await db.query(`UPDATE social_posts SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')},updated_at=$${keys.length+1} WHERE id=$${keys.length+2} RETURNING id`, [...keys.map(k=>allowed[k]),now(),id]);
      if (!result.rowCount) throw new HttpError(404, 'Social post not found');
      return (await db.query('SELECT * FROM social_posts WHERE id=$1',[id])).rows[0];
    },
    async summary() {
      const rows = (await db.query('SELECT platform,status,COUNT(*) AS count FROM social_posts GROUP BY platform,status ORDER BY platform,status')).rows;
      const connectionRows = await connections();
      let li = { connected: false, auto_post_enabled: false };
      try { if (linkedin) li = await linkedin.status(); }
      catch { li = { connected: false, auto_post_enabled: false, unavailable: true }; }
      const automaticPlatforms = connectionRows.filter(item => item.connected && item.auto_post_enabled).map(item => item.platform);
      return { platforms, rows, connections: connectionRows, linkedin: li, automatic_platforms: automaticPlatforms, automatic_delivery: automaticPlatforms.length > 0, note: 'Facebook, Instagram, LinkedIn and X can publish new articles automatically when connected and enabled. TikTok requires a creator-confirmed publishing step.' };
    }
  };
}
 + params.length + ')'); }
      if (to) { params.push(to); where.push('DATE(s.created_at) <= DATE(
    async update(id, input) {
      const allowed = {};
      if (input.caption !== undefined) {
        const caption = String(input.caption).trim();
        if (!caption || caption.length > 5000) throw new HttpError(422, 'Caption must be between 1 and 5000 characters');
        allowed.caption = caption;
      }
      if (input.media_url !== undefined) {
        const media = String(input.media_url || '').trim();
        if (media && !/^https:\/\//i.test(media)) throw new HttpError(422, 'Social video URL must use HTTPS');
        allowed.media_url = media || null;
      }
      if (input.status !== undefined) {
        if (!['draft','approved','paused'].includes(input.status)) throw new HttpError(422, 'Status can only be draft, approved or paused');
        allowed.status = input.status;
      }
      const keys = Object.keys(allowed);
      if (!keys.length) throw new HttpError(422, 'No supported fields supplied');
      const result = await db.query(`UPDATE social_posts SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')},updated_at=$${keys.length+1} WHERE id=$${keys.length+2} RETURNING id`, [...keys.map(k=>allowed[k]),now(),id]);
      if (!result.rowCount) throw new HttpError(404, 'Social post not found');
      return (await db.query('SELECT * FROM social_posts WHERE id=$1',[id])).rows[0];
    },
    async summary() {
      const rows = (await db.query('SELECT platform,status,COUNT(*) AS count FROM social_posts GROUP BY platform,status ORDER BY platform,status')).rows;
      const connectionRows = await connections();
      let li = { connected: false, auto_post_enabled: false };
      try { if (linkedin) li = await linkedin.status(); }
      catch { li = { connected: false, auto_post_enabled: false, unavailable: true }; }
      const automaticPlatforms = connectionRows.filter(item => item.connected && item.auto_post_enabled).map(item => item.platform);
      return { platforms, rows, connections: connectionRows, linkedin: li, automatic_platforms: automaticPlatforms, automatic_delivery: automaticPlatforms.length > 0, note: 'Facebook, Instagram, LinkedIn and X can publish new articles automatically when connected and enabled. TikTok requires a creator-confirmed publishing step.' };
    }
  };
}
 + params.length + ')'); }
      const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
      const total = Number((await db.query('SELECT COUNT(*) AS count FROM social_posts s JOIN articles a ON a.id=s.article_id' + clause, params)).rows[0]?.count || 0);
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
      const queryParams = [...params, safeLimit, (safePage - 1) * safeLimit];
      const rows = (await db.query(`SELECT s.*,a.title AS article_title,a.slug AS article_slug,a.featured_image_url FROM social_posts s JOIN articles a ON a.id=s.article_id${clause} ORDER BY s.created_at DESC LIMIT ${queryParams.length - 1} OFFSET ${queryParams.length}`, queryParams)).rows;
      return { rows, total, page: safePage, limit: safeLimit, pages: Math.ceil(total / safeLimit) };
    },
    async update(id, input) {
      const allowed = {};
      if (input.caption !== undefined) {
        const caption = String(input.caption).trim();
        if (!caption || caption.length > 5000) throw new HttpError(422, 'Caption must be between 1 and 5000 characters');
        allowed.caption = caption;
      }
      if (input.media_url !== undefined) {
        const media = String(input.media_url || '').trim();
        if (media && !/^https:\/\//i.test(media)) throw new HttpError(422, 'Social video URL must use HTTPS');
        allowed.media_url = media || null;
      }
      if (input.status !== undefined) {
        if (!['draft','approved','paused'].includes(input.status)) throw new HttpError(422, 'Status can only be draft, approved or paused');
        allowed.status = input.status;
      }
      const keys = Object.keys(allowed);
      if (!keys.length) throw new HttpError(422, 'No supported fields supplied');
      const result = await db.query(`UPDATE social_posts SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')},updated_at=$${keys.length+1} WHERE id=$${keys.length+2} RETURNING id`, [...keys.map(k=>allowed[k]),now(),id]);
      if (!result.rowCount) throw new HttpError(404, 'Social post not found');
      return (await db.query('SELECT * FROM social_posts WHERE id=$1',[id])).rows[0];
    },
    async summary() {
      const rows = (await db.query('SELECT platform,status,COUNT(*) AS count FROM social_posts GROUP BY platform,status ORDER BY platform,status')).rows;
      const connectionRows = await connections();
      let li = { connected: false, auto_post_enabled: false };
      try { if (linkedin) li = await linkedin.status(); }
      catch { li = { connected: false, auto_post_enabled: false, unavailable: true }; }
      const automaticPlatforms = connectionRows.filter(item => item.connected && item.auto_post_enabled).map(item => item.platform);
      return { platforms, rows, connections: connectionRows, linkedin: li, automatic_platforms: automaticPlatforms, automatic_delivery: automaticPlatforms.length > 0, note: 'Facebook, Instagram, LinkedIn and X can publish new articles automatically when connected and enabled. TikTok requires a creator-confirmed publishing step.' };
    }
  };
}
