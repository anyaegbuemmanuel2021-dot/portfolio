import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), 'utf8');

test('public identity uses accurate web-development and digital-content positioning', () => {
  const home = read('public/index.html');
  const about = read('public/about.html');
  const resume = read('public/resume.html');
  const seed = read('server/seed.js');
  for (const [page, html] of [['homepage', home], ['about page', about], ['resume', resume]]) {
    assert.doesNotMatch(html, /Full-Stack Developer|Full-Stack Development|Backend Developer/i, page + ' must not overstate current professional positioning');
  }
  assert.match(home, /Web Developer/);
  assert.match(home, /AI-assisted promotional videos/);
  assert.match(about, /HTML5/);
  assert.match(about, /CSS3/);
  assert.match(resume, /JavaScript fundamentals/);
  assert.match(seed, /site_title: 'Anyaegbu Emmanuel Ikenna — Web Developer/);
  assert.doesNotMatch(seed, /site_title:.*Full-Stack Developer/);
  assert.doesNotMatch(home, /Happy Clients|Years Coding|data-count=/);
});

test('CMS preserves accurate full-stack project descriptions when showing public profile content', () => {
  const cms = read('public/assets/js/cms.js');
  assert.match(cms, /return String\(value == null \? '' : value\)/);
  assert.doesNotMatch(cms, /replace\(\/full\[\\s-\]\?stack/);
});

test('profile and service copy uses web-development positioning and removes separate design services', () => {
  const about = read('public/about.html');
  const services = read('public/services.html');
  const resume = read('public/resume.html');
  assert.match(services, /services-list/);
  assert.doesNotMatch(services, /UI\/UX design/i);
  assert.doesNotMatch(services, /Responsive Web Design/i);
  assert.match(about, /focused on web development/i);
  assert.match(resume, /web application development/i);
});

test('remaining public metadata and fallback footers do not advertise backend/full-stack services', () => {
  const contact = read('public/contact.html');
  const projects = read('public/projects.html');
  const article = read('public/article.html');
  const articles = read('public/articles.html');
  for (const [page, html] of [['contact', contact], ['projects', projects]]) {
    assert.doesNotMatch(html, /frontend developer|frontend websites/i, page + ' metadata must use web-development positioning');
  }
  for (const [page, html] of [['contact', contact], ['projects', projects], ['article', article], ['articles', articles]]) {
    assert.doesNotMatch(html, /Full-Stack Developer|Frontend & Backend/i, page + ' fallback footer must not claim full-stack delivery');
  }
  assert.match(contact, /website development, web applications/i);
  assert.match(projects, /web development projects/i);
});

test('about page lists demonstrable skills without arbitrary proficiency percentages', () => {
  const html = read('public/about.html');
  assert.match(html, /SIWES Training — Web Development/);
  assert.match(html, /September — November 2025/);
  assert.match(html, /VS Code/);
  assert.doesNotMatch(html, /\b(?:95|93|92|90|88|85|80|75|70)%/);
  assert.doesNotMatch(html, /Freelance Frontend Developer|Certifications Earned/);
});

test('project source links point to this repository project folders', () => {
  const html = read('public/projects.html');
  for (const slug of ['restaurant', 'agency', 'blog', 'shop', 'event', 'calculator']) {
    assert.ok(html.includes('portfolio/tree/main/public/projects/' + slug), 'missing source link for ' + slug);
  }
  assert.doesNotMatch(html, /github\.com\/anyaegbu-emmanuel["/]/);
});

test('all demo sites disclose that brands and sample content are illustrative', () => {
  for (const slug of ['restaurant', 'agency', 'blog', 'shop', 'event', 'calculator']) {
    const html = read('public/projects/' + slug + '/index.html');
    assert.match(html, /Independent portfolio demonstration — sample brand and content only/);
  }
});

test('wedding invitation demo has no expired countdown date or fake RSVP success', () => {
  const html = read('public/projects/event/index.html');
  assert.doesNotMatch(html, /2025|\[EVENT YEAR\]|new Date\(/);
  assert.doesNotMatch(html, /Your RSVP has been received/);
  assert.match(html, /connect this form to an RSVP service/i);
});

test('resume is the only public CV destination and contains confirmed education and training', () => {
  const html = read('public/resume.html');
  assert.match(html, /B\.Sc\. Computer Science — In Progress/);
  assert.match(html, /National Diploma \(ND\), Computer Science/);
  assert.match(html, /SIWES Trainee — Web Development/);
  assert.doesNotMatch(html, /15\+ web applications|500\+ transactions|₦2 million|4\.2x/);
  for (const page of ['public/index.html', 'public/about.html', 'public/projects.html', 'public/services.html', 'public/contact.html', 'public/articles.html', 'public/article.html']) {
    assert.doesNotMatch(read(page), /assets\/files\/Emmanuel_Anyaegbu_CV\.(?:pdf|docx)/);
  }
});

test('public articles page does not expose an empty-state admin prompt or manager link', () => {
  const articles = read('public/articles.html') + read('public/assets/js/articles.js');
  for (const phrase of ['Articles are on the way', 'New articles are being prepared', 'Open article manager', '/admin/#/articles']) {
    assert.equal(articles.includes(phrase), false, `Public articles source should not contain: ${phrase}`);
  }
});

test('CMS skills are allowlisted and testimonials stay hidden until verified', () => {
  const cms = read('public/assets/js/cms.js');
  assert.match(cms, /var allowed =/);
  assert.match(cms, /Keep testimonials hidden until every quote and attribution has been verified/);
});


test('primary navigation stays fixed and readable while scrolling', () => {
  const css = read('public/assets/css/global.css');
  const nav = css.match(/\.nav \{([\s\S]*?)\n\}/);
  assert.ok(nav, 'navigation CSS rule exists');
  assert.match(nav[1], /position:\s*fixed/);
  assert.match(nav[1], /background-color:\s*rgba\(8,8,8,0\.94\)/);
  assert.match(nav[1], /backdrop-filter:\s*blur\(20px\)/);
});

test('social links from the CMS update footer and contact-page profile links', () => {
  const cms = read('public/assets/js/cms.js');
  assert.match(cms, /function renderSocial\(rows, settings\)/);
  assert.match(cms, /\.contact-method__value/);
  assert.match(cms, /Keep every existing matching link in sync/);
  assert.match(cms, /\.footer__socials/);
});

test('CMS scripts are refreshed and public CMS content is not browser-cached', () => {
  const sw = read('public/sw.js');
  const routes = read('server/routes/public.js');
  assert.match(sw, /aei-pwa-v\d+/);
  assert.match(sw, /assets\/js\/cms\.js/);
  assert.match(routes, /Cache-Control': 'no-store, max-age=0/);
});


test('light mode keeps desktop and mobile navigation surfaces and controls readable', () => {
  const css = read('public/assets/css/global.css');
  assert.match(css, /\[data-theme="light"\] \.nav,[\s\S]*?background-color:\s*rgba\(250, 250, 247, 0\.97\)/);
  assert.match(css, /\[data-theme="light"\] \.nav__mobile[\s\S]*?background-color:\s*rgba\(250, 250, 247, 0\.99\)/);
  assert.match(css, /\[data-theme="light"\] \.nav__hamburger span/);
});

test('homepage prioritises four flagship software projects and links to the complete projects catalogue', () => {
  const html = read('public/index.html');
  const projects = read('public/projects.html');
  for (const name of ['XOFT AI — Personal AI Assistant', 'SocialPulse — Social Video Platform', 'Softly Digital — Enterprise CBT Platform', 'MedPulse — Medical Learning Platform']) {
    assert.ok(html.includes(name), 'missing flagship project: ' + name);
  }
  assert.equal((html.match(/<article class="project-card project-card--feature"/g) || []).length, 4);
  assert.match(html, /Smaller builds and website demonstrations are on the projects page/);
  for (const slug of ['restaurant', 'agency', 'blog', 'shop', 'event', 'calculator']) {
    assert.ok(projects.includes('projects/' + slug + '/index.html'), 'missing project-page demo link for ' + slug);
  }
  assert.match(html, /Projects I have built|Software I have built/);
});


test('public article page has no empty-state copy or admin manager link and cards stay compact', () => {
  const articles = read('public/articles.html') + read('public/assets/js/articles.js');
  const css = read('public/assets/css/platform.css');
  for (const phrase of ['Articles are on the way', 'New articles are being prepared', 'Open article manager', '/admin/#/articles']) {
    assert.equal(articles.includes(phrase), false, `Public articles source should not contain: ${phrase}`);
  }
  assert.match(css, /grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(100%,\s*320px\),\s*360px\)\)/);
  assert.match(css, /justify-content:\s*start/);
  assert.match(css, /max-width:\s*360px/);
});


test('homepage project total is editable through admin settings and public CMS data', () => {
  const home = read('public/index.html');
  const cms = read('public/assets/js/cms.js');
  const admin = read('admin/views.js');
  const route = read('server/routes/admin.js');
  const publicRoute = read('server/routes/public.js');
  assert.match(home, /data-cms-setting="project_count"/);
  assert.match(admin, /T\('project_count', 'Projects completed/);
  assert.match(route, /'project_count'/);
  assert.match(publicRoute, /'project_count'/);
  assert.match(cms, /key === 'project_count'/);
});

test('services page is rendered from the admin-managed catalogue without standalone design services', () => {
  const services = read('public/services.html');
  const cms = read('public/assets/js/cms.js');
  const migration = read('server/migrations/014_web_development_positioning.sql');
  assert.match(services, /services-offer-grid services-list/);
  assert.match(cms, /function renderServices\(rows\)/);
  assert.match(migration, /responsive-web-design/);
  assert.match(migration, /ui-ux-design/);
  assert.match(migration, /Social Media Management/);
  assert.match(migration, /Digital Advertising/);
});
