import test from 'node:test';
import assert from 'node:assert/strict';
import { socialService } from '../server/services/social.js';

test('social integration inventory includes Facebook, Instagram, LinkedIn, X and TikTok', async () => {
  const linkedin = { status: async () => ({ connected: false, configured: false }) };
  const social = socialService({ query: async () => ({ rows: [] }) }, { linkedin });
  const connections = await social.connections();
  assert.deepEqual(connections.map(item => item.platform), ['facebook', 'instagram', 'linkedin', 'x', 'tiktok']);
});

test('social integrations never report a connection merely because legacy static credentials exist', async () => {
  const names = ['FACEBOOK_PAGE_ID', 'FACEBOOK_PAGE_ACCESS_TOKEN', 'INSTAGRAM_BUSINESS_ACCOUNT_ID', 'INSTAGRAM_ACCESS_TOKEN'];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  for (const name of names) process.env[name] = 'configured-but-not-oauth-connected';
  try {
    const linkedin = { status: async () => ({ connected: false, configured: false }) };
    const social = socialService({ query: async () => ({ rows: [] }) }, { linkedin });
    const connections = await social.connections();
    assert.equal(connections.find(item => item.platform === 'facebook').connected, false);
    assert.equal(connections.find(item => item.platform === 'instagram').connected, false);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});


test('social connection inventory degrades gracefully when a provider status lookup times out', async () => {
  const linkedin = { status: async () => { throw new Error('database connection timeout'); } };
  const oauth = { status: async platform => {
    if (platform === 'instagram') throw new Error('database connection timeout');
    return { platform, configured: false, connected: false };
  } };
  const social = socialService({ query: async () => ({ rows: [] }) }, { linkedin, oauth });
  const connections = await social.connections();
  assert.equal(connections.length, 5);
  assert.equal(connections.find(item => item.platform === 'instagram').unavailable, true);
  assert.equal(connections.find(item => item.platform === 'linkedin').unavailable, true);
  assert.equal(connections.find(item => item.platform === 'facebook').connected, false);
});

test('social summary remains available when LinkedIn status lookup times out', async () => {
  const linkedin = { status: async () => { throw new Error('database connection timeout'); } };
  const social = socialService({ query: async () => ({ rows: [] }) }, { linkedin });
  const summary = await social.summary();
  assert.equal(summary.linkedin.unavailable, true);
  assert.equal(summary.automatic_delivery, false);
});
