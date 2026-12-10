import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const publicPages = [
  '../public/index.html',
  '../public/about.html',
  '../public/projects.html',
  '../public/project.html',
  '../public/services.html',
  '../public/contact.html',
  '../public/articles.html',
  '../public/article.html',
  '../public/resume.html'
];

test('public pages use external scripts compatible with the strict public CSP', async () => {
  for (const path of publicPages) {
    const html = await read(path);
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    assert.equal(scripts.filter(m => !/\bsrc\s*=/.test(m[1]) && m[2].trim()).length, 0, path);
  }
});

test('contact page loads the external handler and theme bootstrap', async () => {
  const html = await read('../public/contact.html');
  assert.match(html, /src=["']\/assets\/js\/contact-form\.js["']/);
  assert.match(html, /src=["']\/assets\/js\/theme-init\.js["']/);
  const handler = await read('../public/assets/js/contact-form.js');
  assert.match(handler, /aria-invalid/);
  assert.match(handler, /EMAIL_RE/);
  assert.match(handler, /PHONE_RE/);
  assert.match(handler, /url\.origin !== window\.location\.origin/);
  assert.match(handler, /navigateOutboundLink\(savedContact\.whatsappUrl, true\)/);
  assert.match(handler, /navigateOutboundLink\(savedContact\.emailUrl, false\)/);
});

test('admin page does not request third-party icon styles and bootstraps theme locally', async () => {
  const html = await read('../admin/index.html');
  assert.doesNotMatch(html, /cdnjs\.cloudflare\.com|fonts\.googleapis\.com/);
  assert.match(html, /src=["']\/admin\/theme-init\.js["']/);
  assert.match(await read('../admin/theme-init.js'), /localStorage\.getItem\('theme'\)/);
});
