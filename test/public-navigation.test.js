import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const pages = ['public/index.html','public/about.html','public/projects.html','public/services.html','public/contact.html','public/articles.html','public/resume.html'];
const routes = ['/', '/about', '/projects', '/services', '/articles', '/contact', '/resume'];

test('public pages use canonical root-relative navigation routes', () => {
  for (const path of pages) {
    const html = read(path);
    for (const route of routes) assert.ok(html.includes('href="' + route + '"'), path + ' missing ' + route);
    assert.doesNotMatch(html, /href=["'](?:index|about|projects|services|contact|articles|resume)\.html["']/i, path + ' has a legacy page link');
  }
});

test('project demo links resolve from /projects', () => {
  const html = read('public/projects.html');
  for (const slug of ['restaurant','agency','blog','shop','event','calculator']) {
    assert.ok(html.includes('href="/projects/' + slug + '/index.html"'), 'missing demo: ' + slug);
    assert.ok(!html.includes('href="projects/' + slug + '/index.html"'), 'relative demo link: ' + slug);
  }
});

test('active navigation matching uses normalized URL paths', () => {
  const js = read('public/assets/js/main.js');
  assert.ok(js.includes('new URL(href, window.location.origin)'));
  assert.ok(js.includes('window.location.pathname.replace(/\\/+$/, \'\')'));
});
