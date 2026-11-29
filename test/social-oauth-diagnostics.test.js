import test from 'node:test';
import assert from 'node:assert/strict';
import { explainOAuthCallbackError } from '../server/routes/social-integrations.js';

test('Instagram Meta permissions denial gives Unified Login configuration steps without asking for a Facebook Page', () => {
  const message = explainOAuthCallbackError('instagram', 'Permissions error');
  assert.match(message, /Facebook Login for Business/);
  assert.match(message, /META_INSTAGRAM_LOGIN_CONFIG_ID/);
  assert.match(message, /System-user access token/);
  assert.match(message, /instagram_basic/);
  assert.match(message, /instagram_content_publish/);
  assert.match(message, /business_management/);
  assert.match(message, /Advanced Access/);
  assert.match(message, /Facebook Page is not required/i);
  assert.match(message, /Meta returned: Permissions error/);
});

test('OAuth diagnostics preserve unrelated provider errors unchanged', () => {
  assert.equal(explainOAuthCallbackError('instagram', 'User cancelled'), 'User cancelled');
  assert.equal(explainOAuthCallbackError('facebook', 'Permissions error'), 'Permissions error');
});
