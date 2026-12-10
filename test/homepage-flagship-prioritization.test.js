import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

test('homepage leads with the four flagship software projects, not sample website demos', () => {
  const labels = ['XOFT AI — Personal AI Assistant', 'SocialPulse — Social Video Platform', 'Softly Digital — Enterprise CBT Platform', 'MedPulse — Medical Learning Platform'];
  const positions = labels.map(label => html.indexOf(label));
  assert.ok(positions.every(position => position >= 0), 'all four flagship projects must appear');
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'flagship projects must appear in the intended order');
  assert.doesNotMatch(html, /Nneka.s Kitchen|PixelForge|TechNaija|StyleBox NG/i, 'sample demos must not dominate the homepage');
});

test('homepage keeps CMS bindings, accessible landmarks and the real project/contact routes', () => {
  assert.match(html, /data-cms-section="hero"/);
  assert.match(html, /data-cms-section="featured-projects"/);
  assert.match(html, /data-profile-photo/);
  assert.match(html, /class="skip-link"/);
  assert.match(html, /<main\b/);
  assert.match(html, /href="\/projects"/);
  assert.match(html, /href="\/contact"/);
});

test('homepage theme bootstrap is external so the public CSP does not need inline scripts', () => {
  assert.match(html, /<script src="\/assets\/js\/theme-init\.js"><\/script>/);
  assert.doesNotMatch(html, /<script>(?!\s*src=)[\s\S]*?<\/script>/i);
});
