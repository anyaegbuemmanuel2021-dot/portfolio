import test from 'node:test';
import assert from 'node:assert/strict';
import { isSessionIdleExpired, isSessionExpired } from '../server/services/auth.js';

const now = Date.parse('2026-11-29T12:00:00.000Z');

test('idle sessions expire after the configured inactivity window', () => {
  const session = { revoked_at: null, expires_at: '2026-11-29T20:00:00.000Z', last_seen_at: '2026-11-29T10:59:00.000Z' };
  assert.equal(isSessionIdleExpired(session, now, 60), true);
});

test('recently active sessions remain valid inside the idle window', () => {
  const session = { revoked_at: null, expires_at: '2026-11-29T20:00:00.000Z', last_seen_at: '2026-11-29T11:30:00.000Z' };
  assert.equal(isSessionIdleExpired(session, now, 60), false);
  assert.equal(isSessionExpired(session, now, 60), false);
});

test('absolute expiry and revoked sessions remain invalid', () => {
  assert.equal(isSessionExpired({ revoked_at: null, expires_at: '2026-11-29T11:59:00.000Z', last_seen_at: '2026-11-29T11:58:00.000Z' }, now, 60), true);
  assert.equal(isSessionExpired({ revoked_at: '2026-11-29T11:00:00.000Z', expires_at: '2026-11-29T20:00:00.000Z', last_seen_at: '2026-11-29T11:58:00.000Z' }, now, 60), true);
});

test('missing or invalid activity timestamps fail closed', () => {
  assert.equal(isSessionIdleExpired({ last_seen_at: 'invalid' }, now, 60), true);
  assert.equal(isSessionIdleExpired({}, now, 60), true);
});
