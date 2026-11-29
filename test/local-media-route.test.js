import test from 'node:test';
import assert from 'node:assert/strict';
import * as http from '../server/lib/http.js';

test('legacy local media URLs are routed through the permission-checked media endpoint', () => {
  assert.equal(typeof http.legacyLocalMediaRedirect, 'function');
  assert.equal(
    http.legacyLocalMediaRedirect('/media/private/report.pdf'),
    '/api/media/file?key=private%2Freport.pdf'
  );
});

test('legacy local media redirects encode key data without changing the registered key', () => {
  assert.equal(
    http.legacyLocalMediaRedirect('/media/folder/report final.pdf'),
    '/api/media/file?key=folder%2Freport%20final.pdf'
  );
});

test('paths outside the local media namespace are not rewritten', () => {
  assert.equal(http.legacyLocalMediaRedirect('/articles/example'), null);
  assert.equal(http.legacyLocalMediaRedirect('/media'), null);
  assert.equal(http.legacyLocalMediaRedirect('/media/../private.pdf'), null);
  assert.equal(http.legacyLocalMediaRedirect('/media/unsafe%key.pdf'), null);
});
