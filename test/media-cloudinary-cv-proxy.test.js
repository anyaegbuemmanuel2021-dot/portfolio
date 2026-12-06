import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaService } from '../server/services/media.js';

test('existing active Cloudinary CV is migrated to the portfolio media proxy', async () => {
  const key = 'uploads/2026/12/c0678cb9-6856-45e3-ae6b-9a7dae397e67.pdf';
  const cloudUrl = 'https://res.cloudinary.com/dwgprfdoa/raw/upload/' + key;
  const writes = [];
  const row = {
    id: 'media-1',
    url: cloudUrl,
    storage_key: key,
    storage_provider: 'cloudinary',
    mime_type: 'application/pdf',
    variants: '[]'
  };
  const db = {
    async query(sql, params = []) {
      if (sql.includes('FROM media_files')) return { rows: [row] };
      if (sql.includes('FROM biography WHERE cv_url')) return { rows: [{ id: 'bio-1' }] };
      return { rows: [] };
    },
    async tx(fn) {
      return fn({
        dialect: 'sqlite',
        async query(sql, params = []) {
          writes.push({ sql, params });
          return { rows: [] };
        }
      });
    }
  };
  const storage = { name: 'cloudinary', publicUrl: () => cloudUrl };
  const result = await mediaService(db, storage).repairPublicUrls();

  assert.equal(result.checked, 1);
  assert.equal(result.repaired, 1);
  const cvUpdate = writes.find(write => write.sql === 'UPDATE biography SET cv_url = $1 WHERE cv_url = $2');
  assert.ok(cvUpdate, 'the existing biography CV URL should be rewritten');
  assert.equal(cvUpdate.params[0], '/api/media/file?key=' + encodeURIComponent(key));
  assert.equal(cvUpdate.params[1], cloudUrl);
});
