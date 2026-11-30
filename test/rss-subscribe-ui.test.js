import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/articles.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../public/assets/js/articles.js', import.meta.url), 'utf8');

test('RSS subscription action copies the feed URL and explains how to use it', () => {
  assert.match(html, /Get new public articles in your RSS reader as soon as they are published\./);
  assert.match(html, /id="copyRssFeed"/);
  assert.match(html, /id="rssCopyStatus"/);
  assert.match(html, /Copy this address into Feedly, Inoreader, or another RSS reader/);
  assert.match(js, /new URL\('\/feed\.xml', window\.location\.origin\)/);
  assert.match(js, /navigator\.clipboard\.writeText\(rssFeedUrl\)/);
  assert.match(js, /document\.execCommand\('copy'\)/);
  assert.match(js, /window\.prompt\('Copy this RSS feed address into your RSS reader:'/);
});
