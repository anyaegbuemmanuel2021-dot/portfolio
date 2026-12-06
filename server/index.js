import { isActivePublicCv } from './lib/media-access.js';
import { config, assertConfig } from './config.js';
import { connect } from './db.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';
import { log, attachDb } from './lib/logger.js';
import { createApp, rateLimit, mimeFor, isAllowedRequestOrigin } from './lib/http.js';
import { HttpError } from './lib/validate.js';
import { safeEq, isPublicMediaType } from './lib/security.js';
import { createStorage, localStorageProvider, cloudinaryStorageProvider } from './providers/storage.js';
import { createMailer } from './providers/mail.js';
import { authService } from './services/auth.js';
import { leadService } from './services/leads.js';
import { articleService } from './services/articles.js';
import { mediaService } from './services/media.js';
import { analyticsService } from './services/analytics.js';
import { adService } from './services/ads.js';
import { emailService } from './services/email.js';
import { socialService } from './services/social.js';
import { linkedinService } from './services/linkedin.js';
import { socialOAuthService } from './services/social-oauth.js';
import { authRoutes } from './routes/auth.js';
import { publicRoutes } from './routes/public.js';
import { adminRoutes } from './routes/admin.js';
import { entityRoutes } from './routes/entities.js';
import { linkedinRoutes } from './routes/linkedin.js';
import { socialIntegrationRoutes } from './routes/social-integrations.js';
import { setSeoDb } from './routes/seo.js';

export async function buildApp({ db, storage, mailer, legacyCloudinaryStorage: injectedLegacyCloudinaryStorage } = {}) {
  assertConfig(); db ||= await connect(); storage ||= createStorage(); mailer ||= createMailer(); attachDb(db); setSeoDb(db);
  if (process.env.AUTO_MIGRATE !== 'false') await migrate(db, m => log.info('migration ' + m)); await seed(db);
  const auth = authService(db, mailer); const media = mediaService(db, storage); await media.repairPublicUrls(); const legacyLocalStorage = localStorageProvider(); const legacyCloudinaryStorage = injectedLegacyCloudinaryStorage || (config.storage.cloudinary.cloudName && config.storage.cloudinary.apiSecret ? cloudinaryStorageProvider() : null); const ads = adService(db);
  const analytics = analyticsService(db, { siteHost: new URL(config.siteUrl).hostname }); await analytics.purgeVisitorDetails(); const email = emailService(db, mailer); const leads = leadService(db, { mailer }); const linkedin = linkedinService(db); const oauth = socialOAuthService(db); const social = socialService(db, { linkedin, oauth }); const articles = articleService(db, { syncUsage: media.syncUsage, onPublished: articleId => social.publishArticle(articleId) });
  const app = createApp({ log, db });
  // Public, same-origin media delivery. Object-storage credentials remain server-side.
  app.get('/api/media/file', async ctx => {
    const key = String(ctx.query.key || '');
    if (!/^[a-zA-Z0-9/_.-]{1,500}$/.test(key) || key.includes('..')) throw new HttpError(400, 'Invalid media key');
    // Only deliver objects registered in the media library. A syntactically
    // valid key alone must never become an object-storage read capability.
    const biographyCvUrl = (await db.query('SELECT cv_url FROM biography LIMIT 1')).rows[0]?.cv_url;
    const record = (await db.query('SELECT storage_provider, mime_type FROM media_files WHERE storage_key = $1 LIMIT 1', [key])).rows[0];
    // Older portfolios may have a CV URL saved directly from Cloudinary without
    // a corresponding media_files row. Permit only the exact active CV object,
    // never arbitrary Cloudinary keys. Its delivery URL is issued below only
    // after this exact active-CV check succeeds.
    const legacyCloudinaryCv = !record && Boolean(legacyCloudinaryStorage)
      && isActivePublicCv({ key, cvUrl: biographyCvUrl, siteUrl: config.siteUrl, cloudName: config.storage.cloudinary.cloudName })
      && /^https:\/\/res\.cloudinary\.com\//i.test(String(biographyCvUrl || ''))
      && /\.(pdf|docx)$/i.test(key);
    if (!record && !legacyCloudinaryCv) throw new HttpError(404, 'Media not found');
    const mimeType = record?.mime_type || (/\.docx$/i.test(key) ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf');
    const publicMedia = isPublicMediaType(mimeType);
    const activeCv = legacyCloudinaryCv || (['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(mimeType)
      && await isActivePublicCv({ key, cvUrl: biographyCvUrl, siteUrl: config.siteUrl, cloudName: config.storage.cloudinary.cloudName }));
    if (!publicMedia && !activeCv) {
      const access = await auth.resolve(ctx.cookies.sid);
      if (!access?.admin.permissions.includes('media')) throw new HttpError(404, 'Media not found');
    }
    const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'audio/wav']);
    if (!allowedTypes.has(mimeType)) throw new HttpError(404, 'Media not found');
    // The active CV is already a public Cloudinary asset. Redirect the
    // browser to that exact, validated asset instead of proxy-fetching a
    // request-derived remote URL from the server.
    let cloudinaryCvUrl = false;
    try { cloudinaryCvUrl = new URL(String(biographyCvUrl)).hostname === 'res.cloudinary.com'; } catch {}
    const cloudinaryActiveCv = activeCv && record?.storage_provider === 'cloudinary' && cloudinaryCvUrl;
    if (legacyCloudinaryCv || cloudinaryActiveCv) {
      const publicUrl = legacyCloudinaryStorage.publicUrl(key);
      // Cloudinary's attachment flag makes the final CDN response download
      // the CV instead of rendering it inline in the browser.
      const deliveryUrl = publicUrl.replace('/upload/', '/upload/fl_attachment:Anyaegbu-Emmanuel-Ikenna-CV.pdf/');
      return { __raw: true, status: 302, headers: {
        Location: deliveryUrl,
        'Cache-Control': 'public, max-age=300',
        'X-Robots-Tag': 'noindex',
        'X-Content-Type-Options': 'nosniff',
      }, body: '' };
    }
    let body;
    try {
      if (record.storage_provider === storage.name) body = await storage.get(key);
      else if (record.storage_provider === 'local') body = await legacyLocalStorage.get(key);
      else if (record.storage_provider === 'cloudinary' && legacyCloudinaryStorage) body = await legacyCloudinaryStorage.get(key);
      else throw new Error('Unsupported legacy storage provider');
    } catch (error) {
      log.error('media_delivery_failed', { provider: record?.storage_provider || 'cloudinary-legacy', reason: String(error?.message || error).slice(0, 240) });
      throw new HttpError(502, 'Media storage could not deliver this file');
    }
    return { __raw: true, status: 200, headers: { 'Content-Type': mimeType, 'Content-Length': body.length, 'Content-Disposition': 'inline', 'Cache-Control': publicMedia || activeCv ? 'public, max-age=300' : 'private, no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' }, body };
  });
  app.middleware = async (ctx, opts) => {
    const m = ctx.req.method;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) {
      const origin = ctx.req.headers.origin;
      if (origin) {
        let parsed;
        try { parsed = new URL(origin); } catch { throw new HttpError(403, 'Cross-origin request blocked'); }
        if (parsed.origin !== origin || parsed.username || parsed.password) throw new HttpError(403, 'Cross-origin request blocked');
        const trustedOrigins = new Set([new URL(config.siteUrl).origin, ...config.allowedOrigins]);
        if (!trustedOrigins.has(origin)) throw new HttpError(403, 'Cross-origin request blocked');
      }
    }
    if (config.isProd && opts.auth && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) {
      const trustedOrigins = new Set([new URL(config.siteUrl).origin, ...config.allowedOrigins]);
      if (!isAllowedRequestOrigin(ctx.req.headers, trustedOrigins)) throw new HttpError(403, 'Authenticated changes must come from the trusted portfolio origin.');
    }
    if (!opts.auth) return; await rateLimit('adm:' + ctx.ipHash, 300, 60e3);
    const r = await auth.resolve(ctx.cookies.sid); if (!r) throw new HttpError(401, 'Authentication required');
    if (m !== 'GET' && !safeEq(ctx.req.headers['x-csrf-token'] || '', r.csrf)) throw new HttpError(403, 'Invalid CSRF token');
    if (typeof opts.auth === 'string' && !r.admin.permissions.includes(opts.auth)) throw new HttpError(403, 'You do not have permission for this action');
    Object.assign(ctx, { admin: r.admin, session: r.session, csrf: r.csrf, rawToken: ctx.cookies.sid });
  };
  authRoutes(app, { auth, db }); const deps = { db, auth, articles, media, leads, email, ads, analytics, storage, mailer, social, linkedin, oauth, syncUsage: media.syncUsage };
  publicRoutes(app, deps); linkedinRoutes(app, deps); socialIntegrationRoutes(app, deps); adminRoutes(app, deps); entityRoutes(app, deps); // specific admin routes first, generic /api/admin/:entity last
  return { app, db, deps };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const { app, db, deps } = await buildApp(); const social = deps.social; const server = app.server().listen(config.port, () => log.info('listening', { port: config.port, env: config.env, db: db.dialect }));
  const publishDueArticles = async () => { await deps.articles.publishDue(); };
  const publishDueSocialPosts = async () => { const result = await social.publishDuePosts({ limit: 25 }); if (result.processed) log.info('scheduled social posts processed', { processed: result.processed, results: result.results }); };
  const visitorRetention = setInterval(() => deps.analytics.purgeVisitorDetails().catch(err => log.error('visitor retention cleanup failed', { error: err.message })), 24 * 60 * 60e3); visitorRetention.unref();
  const bg = setInterval(() => {
    publishDueArticles().catch(err => log.error('scheduled article publishing failed', { error: err.message }));
    publishDueSocialPosts().catch(err => log.error('scheduled social publishing failed', { error: err.message }));
  }, 30e3); bg.unref();
  publishDueArticles().catch(err => log.error('scheduled article publishing failed', { error: err.message }));
  publishDueSocialPosts().catch(err => log.error('scheduled social publishing failed', { error: err.message }));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => db.close().then(() => process.exit(0))); });
}
