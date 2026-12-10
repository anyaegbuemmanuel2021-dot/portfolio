import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('contact page uses same-origin external scripts only', async () => {
  const html = await read('../public/contact.html');
  const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)];
  assert.equal(scripts.filter(m => !/\\bsrc\\s*=/.test(m[1]) && m[2].trim()).length, 0);
  assert.match(html, /src=["']\\/assets\\/js\\/contact-form\\.js["']/);
  assert.match(html, /src=["']\\/assets\\/js\\/theme-init\\.js["']/);
});

test('admin page does not request third-party icon styles and bootstraps theme locally', async () => {
  const html = await read('../admin/index.html');
  assert.doesNotMatch(html, /cdnjs\\.cloudflare\\.com|fonts\\.googleapis\\.com/);
  assert.match(html, /src=["']\\/admin\\/theme-init\\.js["']/);
  assert.match(await read('../admin/theme-init.js'), /localStorage\\.getItem\\('theme'\\)/);
});
