import test from 'node:test';
import assert from 'node:assert/strict';
import { persistSocialPublishFailure } from '../server/routes/social-integrations.js';

test('social publish failure persistence does not throw over the original provider error', async () => {
  const attempted = [];
  const oldError = console.error;
  console.error = () => {};
  try {
    const persisted = await persistSocialPublishFailure({
      db: { query: async () => { attempted.push('status'); throw new Error('API access blocked'); } },
      social: { recordEvent: async () => { attempted.push('event'); throw new Error('event storage unavailable'); } },
      auth: { audit: async () => { attempted.push('audit'); throw new Error('audit storage unavailable'); } },
      ctx: {}, row: { id: 'post-1', platform: 'instagram' },
      message: 'Instagram provider rejected the post',
      providerDetails: { provider_http_status: 403 },
    });
    assert.equal(persisted, false);
    assert.deepEqual(attempted.sort(), ['audit', 'event', 'status']);
  } finally {
    console.error = oldError;
  }
});

test('social publish failure persistence completes all records when storage is available', async () => {
  const attempted = [];
  const persisted = await persistSocialPublishFailure({
    db: { query: async () => { attempted.push('status'); return { rowCount: 1 }; } },
    social: { recordEvent: async () => { attempted.push('event'); } },
    auth: { audit: async () => { attempted.push('audit'); } },
    ctx: {}, row: { id: 'post-2', platform: 'facebook' },
    message: 'Facebook provider rejected the post',
  });
  assert.equal(persisted, true);
  assert.deepEqual(attempted.sort(), ['audit', 'event', 'status']);
});
