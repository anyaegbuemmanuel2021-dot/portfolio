import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

const serviceNames = [
  'Web Development',
  'Web Application Development',
  'Website Deployment &amp; Maintenance',
  'Search Engine Optimisation',
  'Social Media Management',
  'AI-Assisted Video &amp; Content Creation',
  'Digital Advertising'
];

test('homepage uses web-development positioning and displays the admin-managed project total with a plus sign', () => {
  const home = read('public/index.html');
  const cms = read('public/assets/js/cms.js');
  const admin = read('admin/views.js');
  assert.doesNotMatch(home, /Responsive Design|Developer\.<br\s*\/?\s*>Designer\./i);
  assert.match(home, /data-cms-setting="project_count"/);
  assert.match(admin, /T\('project_count', 'Projects completed/);
  assert.match(cms, /key === 'project_count'[\s\S]*?\+ '\+'/);
});

test('homepage presents a concise expertise overview and links to the full services catalogue', () => {
  const home = read('public/index.html');
  const section = home.split('<section class="expertise section"')[1]?.split('</section>')[0] || '';
  for (const name of ['Web &amp; application development', 'Full-stack project development', 'AI-assisted creative work']) {
    assert.ok(section.includes(name), 'Missing homepage expertise: ' + name);
  }
  assert.equal((section.match(/<li class="expertise__item"/g) || []).length, 3);
  assert.match(section, /href=["'](?:\/services|services\.html)["']/);
});

test('services page fallback lists the same seven services as the admin catalogue', () => {
  const services = read('public/services.html');
  const section = services.split('<div class="services-offer-grid services-list"')[1]?.split('</div>\n    </div>\n  </section>')[0] || '';
  for (const name of serviceNames) assert.ok(section.includes(name), 'Missing services-page offering: ' + name);
  assert.equal((section.match(/<article class="services-offer/g) || []).length, 7);
});

test('public service lists and contact options stay connected to the same admin-managed service data', () => {
  const cms = read('public/assets/js/cms.js');
  assert.match(cms, /function renderServices\(rows\)/);
  assert.match(cms, /function renderHomeServices\(rows\)/);
  assert.match(cms, /function renderServiceOptions\(rows\)/);
  assert.match(cms, /renderServices\(data\.services \|\| \[\]\); renderHomeServices\(data\.services \|\| \[\]\); renderServiceOptions\(data\.services \|\| \[\]\)/);
});

test('article metadata and fallback footers use web-development positioning', () => {
  const articles = read('public/articles.html');
  const article = read('public/article.html');
  for (const [page, html] of [['articles', articles], ['article', article]]) {
    assert.doesNotMatch(html, /Frontend Developer|frontend and backend development|frontend development/i, page + ' metadata and footer should use web-development positioning');
    assert.match(html, /Web Development · Web Applications · Digital Content/);
  }
});
