import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../public/assets/js/resume.js', import.meta.url), 'utf8');

async function renderDownloadLink(cvUrl) {
  const attributes = {};
  const download = {
    href: '',
    hidden: true,
    setAttribute(name, value) { attributes[name] = value; }
  };
  const printButton = { addEventListener() {} };
  const context = {
    document: {
      getElementById(id) {
        return id === 'downloadResume' ? download : id === 'printResume' ? printButton : null;
      }
    },
    window: { location: { origin: 'https://portfolio.example' }, print() {} },
    URL,
    fetch: async () => ({
      ok: true,
      json: async () => ({ data: { biography: { cv_url: cvUrl } } })
    })
  };
  vm.runInNewContext(source, context);
  await new Promise(resolve => setImmediate(resolve));
  return { download, attributes };
}

test('legacy Cloudinary raw CV links use the same-origin attachment endpoint', async () => {
  const { download, attributes } = await renderDownloadLink(
    'https://res.cloudinary.com/dwgprfdoa/raw/upload/uploads/2026/12/example.pdf'
  );
  assert.equal(download.href, '/api/media/file?key=' + encodeURIComponent('uploads/2026/12/example.pdf'));
  assert.equal(download.hidden, false);
  assert.equal(attributes.download, 'Anyaegbu-Emmanuel-Ikenna-CV.pdf');
});

test('new same-origin CV links remain on the registered media endpoint', async () => {
  const url = '/api/media/file?key=' + encodeURIComponent('uploads/2026/12/new-cv.pdf');
  const { download } = await renderDownloadLink(url);
  assert.equal(download.href, new URL(url, 'https://portfolio.example').href);
  assert.equal(download.hidden, false);
});

test('unrecognized Cloudinary delivery URLs do not expose a broken download action', async () => {
  const { download } = await renderDownloadLink('https://res.cloudinary.com/dwgprfdoa/image/upload/profile.png');
  assert.equal(download.hidden, true);
});
