import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SITE_URL = 'https://portfolio.example';
const { setSeoDb, dynamicText, dynamicHtml, decorateHtml } = await import('../server/routes/seo.js');
let queryCount = 0;
const { config } = await import('../server/config.js');

const article = {
  id: 'article-1', title: 'Search Ready Article', slug: 'search-ready-article', author_name: 'Anyaegbu Emmanuel Ikenna',
  excerpt: 'A useful article description.', content_html: '<h2>Overview</h2><h4>Details</h4><p><a href="/assets/files/Emmanuel_Anyaegbu_CV.pdf">Download CV</a></p>', canonical_url: null,
  featured_image_url: 'https://cdn.example.com/article-cover.webp',
  published_at: '2026-11-01T10:00:00.000Z', updated_at: '2026-11-02T10:00:00.000Z'
};
const project = {
  id: 'project-1', title: 'SEO Project', slug: 'seo-project', summary: 'A project summary.',
  description: 'A longer project description.', cover_url: 'https://cdn.example.com/project.webp',
  url: 'https://project.example.com', repo_url: 'https://github.com/example/project',
  category: 'Web development', is_published: true, updated_at: '2026-11-03T10:00:00.000Z'
};
const service = {
  id: 'service-1', title: 'Website Development', slug: 'website-development',
  summary: 'Responsive websites for businesses.', description: 'Planning, design and development.',
  price_note: 'Scoped to your needs', is_published: true, updated_at: '2026-11-04T10:00:00.000Z'
};
const db = {
  async query(sql, params = []) {
    queryCount++;
    if (sql.includes("key = 'canonical_base'")) return { rows: [{ value: 'https://portfolio.example/' }] };
    if (sql.includes('FROM articles') && sql.includes('lower(a.slug)')) return { rows: params[0] === 'draft' ? [] : [{ ...article, featured_image_url: article.featured_image_url || 'https://cdn.example.com/inline.webp' }] };
    if (sql.includes('FROM article_images')) return { rows: [{ article_id: 'article-1', url: 'https://cdn.example.com/inline.webp', alt: 'Article illustration' }] };
    if (sql.includes('FROM articles') && (sql.includes('excerpt FROM articles') || sql.includes('content_html'))) return { rows: [article] };
    if (sql.includes('FROM articles') && sql.includes('canonical_url')) { assert.match(sql, /SELECT id, title, slug/); return { rows: [article] }; }
    if (sql.includes('FROM projects')) return { rows: sql.includes('is_published = TRUE') && !project.is_published ? [] : [project] };
    if (sql.includes('FROM services')) return { rows: sql.includes('is_published = TRUE') && !service.is_published ? [] : [service] };
    return { rows: [] };
  }
};
setSeoDb(db);

test('sitemap omits articles whose canonical URL points to another host', async () => {
  article.canonical_url = 'https://external.example/original-article';
  const xml = await dynamicText('/sitemap.xml');
  assert.doesNotMatch(xml, /https:\/\/external\.example\/original-article/);
  assert.doesNotMatch(xml, /https:\/\/portfolio\.example\/articles\/search-ready-article/);
  article.canonical_url = null;
});

test('dynamic sitemap includes published articles, projects, services and their images', async () => {
  const xml = await dynamicText('/sitemap.xml');
  assert.match(xml, /https:\/\/portfolio\.example\/articles\/search-ready-article/);
  assert.match(xml, /https:\/\/portfolio\.example\/projects\/seo-project/);
  assert.match(xml, /https:\/\/portfolio\.example\/services\/website-development/);
  assert.match(xml, /https:\/\/cdn\.example\.com\/article-cover\.webp/);
  assert.match(xml, /https:\/\/cdn\.example\.com\/inline\.webp/);
  assert.match(xml, /https:\/\/cdn\.example\.com\/project\.webp/);
  assert.match(xml, /xmlns:image="http:\/\/www\.google\.com\/schemas\/sitemap-image\/1\.1"/);
});

test('CMS project and service slugs render editable SEO metadata and canonical URLs', async () => {
  project.seo_title = 'Custom Project SEO Title';
  project.seo_description = 'A custom description written for this project page and intended to explain its purpose to search visitors.';
  project.canonical_url = 'https://portfolio.example/work/seo-project';
  service.seo_title = 'Custom Service SEO Title';
  service.seo_description = 'A custom service description written for this page and intended to explain its value to potential clients.';
  service.canonical_url = 'https://portfolio.example/offerings/web-development';
  const projectPage = await dynamicHtml('/projects/seo-project');
  assert.match(projectPage, /<link rel="canonical" href="https:\/\/portfolio\.example\/work\/seo-project">/);
  assert.match(projectPage, /"@type":"CreativeWork"/);
  assert.match(projectPage, /Custom Project SEO Title/);
  assert.match(projectPage, /project\.webp/);

  const servicePage = await dynamicHtml('/services/website-development');
  assert.match(servicePage, /<link rel="canonical" href="https:\/\/portfolio\.example\/offerings\/web-development">/);
  assert.match(servicePage, /"@type":"Service"/);
  assert.match(servicePage, /Custom Service SEO Title/);
});

test('unpublished CMS projects and services cannot fall through to legacy static pages or stay in the sitemap', async () => {
  project.is_published = false;
  assert.deepEqual(await dynamicHtml('/projects/seo-project'), { status: 404, body: 'Not found' });
  service.is_published = false;
  assert.deepEqual(await dynamicHtml('/services/website-development'), { status: 404, body: 'Not found' });
  const sitemap = await dynamicText('/sitemap.xml');
  assert.doesNotMatch(sitemap, /projects\/seo-project/);
  assert.doesNotMatch(sitemap, /services\/website-development/);
  assert.doesNotMatch(sitemap, /projects\/(restaurant|agency|blog|shop|event|calculator)/);
  project.is_published = true;
  service.is_published = true;
});

test('project and service HTML decoration honours CMS SEO overrides', async () => {
  const shell = '<!doctype html><html><head><title>Old</title><meta name="description" content="Old description"></head><body></body></html>';
  const projectHtml = await decorateHtml(shell, '/projects/seo-project');
  assert.match(projectHtml, /<link rel="canonical" href="https:\/\/portfolio\.example\/work\/seo-project">/);
  assert.match(projectHtml, /Custom Project SEO Title/);
  assert.match(projectHtml, /custom description written for this project page/i);
  const serviceHtml = await decorateHtml(shell, '/services/website-development');
  assert.match(serviceHtml, /<link rel="canonical" href="https:\/\/portfolio\.example\/offerings\/web-development">/);
  assert.match(serviceHtml, /Custom Service SEO Title/);
  assert.match(serviceHtml, /custom service description written for this page/i);
  project.canonical_url = 'https://external.example/canonical-project';
  const sitemap = await dynamicText('/sitemap.xml');
  assert.doesNotMatch(sitemap, /external\.example\/canonical-project/);
  project.canonical_url = 'https://portfolio.example/work/seo-project';
  assert.match(await dynamicText('/sitemap.xml'), /https:\/\/portfolio\.example\/work\/seo-project/);
  project.canonical_url = null;
  service.canonical_url = null;
});


test('Cloudinary article social previews use a public 1200x630 JPEG with complete Open Graph metadata', async () => {
  const previousCloud = config.storage.cloudinary.cloudName;
  const previousImage = article.featured_image_url;
  config.storage.cloudinary.cloudName = 'portfolio-cloud';
  article.featured_image_url = 'https://res.cloudinary.com/portfolio-cloud/image/upload/v1730000000/articles/cover.webp';
  try {
    const shell = '<!doctype html><html><head><title>Article</title><meta name="description" content="Old description"></head><body><article id="articleView">Loading</article></body></html>';
    const html = await decorateHtml(shell, '/articles/search-ready-article');
    assert.match(html, /property="og:image" content="https:\/\/res\.cloudinary\.com\/portfolio-cloud\/image\/upload\/f_jpg,q_auto,w_1200,h_630,c_fill,g_auto\/v1730000000\/articles\/cover\.webp"/);
    assert.match(html, /property="og:image:type" content="image\/jpeg"/);
    assert.match(html, /property="og:image:width" content="1200"/);
    assert.match(html, /property="og:image:height" content="630"/);
    assert.match(html, /property="og:image:secure_url"/);
    assert.match(html, /property="og:image:alt" content="Search Ready Article"/);
    assert.match(html, /"author":\{"@type":"Person","name":"Anyaegbu Emmanuel Ikenna"\}/);
    assert.match(html, /<div class="article__meta">2026-11-01 · By Anyaegbu Emmanuel Ikenna<\/div>/);
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
    assert.match(html, /property="article:published_time"/);
    assert.match(html, /property="article:modified_time"/);
    assert.match(html, /class="article__hero" src="https:\/\/res\.cloudinary\.com\/portfolio-cloud\/image\/upload\/v1730000000\/articles\/cover\.webp"/);
  } finally {
    config.storage.cloudinary.cloudName = previousCloud;
    article.featured_image_url = previousImage;
  }
});

test('article and static HTML pages receive clean canonical and social metadata', async () => {
  const html = '<!doctype html><html><head><title>Article</title><meta name="description" content="Old description"></head><body><article id="articleView">Loading</article></body></html>';
  const decorated = await decorateHtml(html, '/articles/search-ready-article');
  assert.match(decorated, /<link rel="canonical" href="https:\/\/portfolio\.example\/articles\/search-ready-article">/);
  assert.match(decorated, /property="og:image" content="https:\/\/cdn\.example\.com\/article-cover\.webp"/);
  assert.match(decorated, /"@type":"Article"/);
  assert.ok(decorated.includes('<h1 class="article__title">Search Ready Article</h1>'));
  assert.match(decorated, /href="\/resume"/);
  assert.doesNotMatch(decorated, /Emmanuel_Anyaegbu_CV\.pdf/);
  assert.match(decorated, /<h3>Details<\/h3>/);
  assert.doesNotMatch(decorated, /<h4>/);

  const staticPage = await decorateHtml(html, '/about.html');
  assert.match(staticPage, /<link rel="canonical" href="https:\/\/portfolio\.example\/about">/);
  assert.match(staticPage, /<meta name="robots" content="index, follow, max-image-preview:large">/);
  assert.match(staticPage, /<link rel="alternate" type="application\/rss\+xml" title="Anyaegbu Emmanuel — Articles" href="https:\/\/portfolio\.example\/feed\.xml">/);
  assert.equal((staticPage.match(/type="application\/rss\+xml"/g) || []).length, 1);
});


test('article listings expose article links without injecting SEO-only project or service sections', async () => {
  const shell = '<!doctype html><html><head><title>Listing</title><meta name="description" content="A useful listing page description for visitors and search engines."></head><body><div id="articleList"></div></body></html>';
  const articles = await decorateHtml(shell, '/articles');
  assert.ok(articles.includes('href="/articles/search-ready-article"'));

  // Project and service listings are rendered by the frontend itself. SEO
  // decoration must not append extra index-link sections to either page.
  const projects = await decorateHtml(shell, '/projects');
  assert.ok(!projects.includes('Explore individual project case studies'));
  assert.ok(!projects.includes('href="/projects/seo-project"'));

  const services = await decorateHtml(shell, '/services');
  assert.ok(!services.includes('Explore individual service details'));
  assert.ok(!services.includes('href="/services/website-development"'));
});

test('unpublished article slugs return a real 404 instead of an indexable article shell', async () => {
  const missing = await dynamicHtml('/articles/draft');
  assert.deepEqual(missing, { status: 404, body: 'Not found' });
});


test('RSS feed is validly namespaced, self-discoverable and includes published article links', async () => {
  const xml = await dynamicText('/feed.xml');
  assert.match(xml, /xmlns:content="http:\/\/purl\.org\/rss\/1\.0\/modules\/content\//);
  assert.match(xml, /xmlns:atom="http:\/\/www\.w3\.org\/2005\/Atom"/);
  assert.match(xml, /<atom:link href="https:\/\/portfolio\.example\/feed\.xml" rel="self" type="application\/rss\+xml"\s*\/>/);
  assert.match(xml, /https:\/\/portfolio\.example\/articles\/search-ready-article/);
  assert.match(xml, /<content:encoded>/);
});

test('robots.txt points crawlers to the dynamic sitemap and keeps private routes disallowed', async () => {
  const robots = await dynamicText('/robots.txt');
  assert.deepEqual(robots.split(/\r?\n/), [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    'Sitemap: https://portfolio.example/sitemap.xml',
    ''
  ]);
});

test('RSS feed exposes a safe public featured image for social publishing integrations', async () => {
  const xml = await dynamicText('/feed.xml');
  assert.match(xml, /xmlns:media="http:\/\/search\.yahoo\.com\/mrss\//);
  assert.match(xml, /<media:content url="https:\/\/cdn\.example\.com\/article-cover\.webp" medium="image" \/>/);
  assert.match(xml, /<enclosure url="https:\/\/cdn\.example\.com\/article-cover\.webp" type="image\/webp" length="0" \/>/);
});


test('article SEO lookup accepts the same numeric slug aliases as the public article API', async () => {
  const html = '<!doctype html><html><head><title>Article</title><meta name="description" content="Old description"></head><body><article id="articleView">Loading</article></body></html>';
  assert.equal(await dynamicHtml('/articles/search-ready-article-2'), null);
  const decorated = await decorateHtml(html, '/articles/search-ready-article-2');
  assert.match(decorated, /<h1 class="article__title">Search Ready Article<\/h1>/);
  assert.match(decorated, /<link rel="canonical" href="https:\/\/portfolio\.example\/articles\/search-ready-article">/);
});


test('static page SEO decoration reuses canonical base instead of querying the database on every page view', async () => {
  setSeoDb(db);
  queryCount = 0;
  const shell = '<!doctype html><html><head><title>About</title><meta name="description" content="About page description for visitors and search engines."></head><body></body></html>';
  await decorateHtml(shell, '/about.html');
  const firstPageQueries = queryCount;
  await decorateHtml(shell, '/about.html');
  assert.equal(queryCount, firstPageQueries, 'repeated page views should use the cached canonical base');
});


test('article social preview falls back to the first gallery image when no featured image is set', async () => {
  const previousImage = article.featured_image_url;
  article.featured_image_url = null;
  try {
    const shell = '<!doctype html><html><head><title>Article</title><meta name="description" content="Old description"></head><body><article id="articleView">Loading</article></body></html>';
    const html = await decorateHtml(shell, '/articles/search-ready-article');
    assert.match(html, /property="og:image" content="https:\\/\\/cdn\\.example\\.com\\/inline\\.webp"/);
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
    assert.match(html, /name="twitter:image" content="https:\\/\\/cdn\\.example\\.com\\/inline\\.webp"/);
  } finally { article.featured_image_url = previousImage; }
});
