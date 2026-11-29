import test from 'node:test';
import assert from 'node:assert/strict';
import { securityPosture } from '../server/lib/security.js';

test('security posture reports production controls without exposing secret values', () => {
  const report = securityPosture({
    isProd: true,
    authSecret: 'a'.repeat(48),
    sessionHours: 8, sessionIdleMinutes: 60,
    siteUrl: 'https://portfolio.example',
    allowedOrigins: ['https://portfolio.example'],
    enforceSiteHost: true,
    turnstile: { siteKey: 'public-site-key', secretKey: 'private-secret' },
  }, { TRUST_PROXY: 'true' });
  assert.equal(report.find(x => x.key === 'auth_secret').status, 'ready');
  assert.equal(report.find(x => x.key === 'secure_cookies').status, 'ready');
  assert.equal(report.find(x => x.key === 'host_validation').status, 'ready');
  assert.equal(report.find(x => x.key === 'turnstile').status, 'ready');
  assert.equal(JSON.stringify(report).includes('private-secret'), false);
  assert.equal(JSON.stringify(report).includes('public-site-key'), false);
});

test('security posture flags weak or missing production controls', () => {
  const report = securityPosture({
    isProd: true, authSecret: 'short', sessionHours: 48, sessionIdleMinutes: 120, siteUrl: 'http://portfolio.example',
    allowedOrigins: [], enforceSiteHost: false, turnstile: { siteKey: '', secretKey: '' },
  }, {});
  for (const key of ['auth_secret', 'https_origin', 'host_validation', 'turnstile', 'session_lifetime', 'session_idle']) {
    assert.equal(report.find(x => x.key === key).status, 'action_required', key);
  }
});
