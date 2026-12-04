import test from 'node:test';
import assert from 'node:assert/strict';
import { metaApiError } from '../server/services/social-oauth.js';
import { socialPublishFailureStatus } from '../server/routes/social-integrations.js';

test('Meta API failures retain HTTP status, OAuth code, subcode and trace ID', async () => {
  const response = new Response(JSON.stringify({
    error: {
      message: 'API access blocked.',
      type: 'OAuthException',
      code: 200,
      error_subcode: 5258001,
      fbtrace_id: 'A-test-trace-id',
    },
  }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  const data = await response.json();
  const error = metaApiError(response, data, 'Instagram publishing failed');

  assert.equal(error.message, 'API access blocked.');
  assert.equal(error.providerHttpStatus, 400);
  assert.equal(error.providerCode, '200');
  assert.equal(error.providerSubcode, '5258001');
  assert.equal(error.providerTraceId, 'A-test-trace-id');
  assert.equal(socialPublishFailureStatus(error), 400);
});

test('Meta API failures without structured details still retain their HTTP status', () => {
  const response = { status: 403 };
  const error = metaApiError(response, {}, 'Instagram publishing failed');
  assert.equal(error.message, 'Instagram publishing failed (HTTP 403)');
  assert.equal(error.providerHttpStatus, 403);
  assert.equal(error.providerCode, null);
  assert.equal(error.providerSubcode, null);
});
