import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const articleRenderer = await readFile(new URL('../public/assets/js/articles.js', import.meta.url), 'utf8');
const articleTemplate = await readFile(new URL('../public/article.html', import.meta.url), 'utf8');
const seoRenderer = await readFile(new URL('../server/routes/seo.js', import.meta.url), 'utf8');

test('article background music attempts autoplay and provides a tap-to-play fallback', () => {
  assert.match(articleRenderer, /player\.autoplay\s*=\s*true/);
  assert.match(articleRenderer, /player\.play\(\)/);
  assert.match(articleRenderer, /catch\s*\(/);
  assert.match(articleRenderer, /Play article music/i);
});

test('article page advertises its WAV soundtrack in Open Graph metadata', () => {
  assert.match(articleRenderer, /setMeta\(['"]og:audio['"]/);
  assert.match(articleRenderer, /setMeta\(['"]og:audio:type['"]/);
});

test('server-rendered article HTML includes the soundtrack for social crawlers and audio-capable clients', () => {
  assert.match(seoRenderer, /a\.music_url/);
  assert.match(seoRenderer, /og:audio/);
  assert.match(seoRenderer, /audio\/wav/);
  assert.match(seoRenderer, /<audio class=\\\"article__audio\\\" controls autoplay loop/);
});
