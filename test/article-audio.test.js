import test from 'node:test';
import assert from 'node:assert/strict';
import { sniff } from '../server/services/media.js';
import { isPublicMediaType } from '../server/lib/security.js';

test('accepts a structurally valid PCM WAV as public article audio', () => {
  const b = Buffer.alloc(44 + 4);
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(22050, 24); b.writeUInt32LE(44100, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(4, 40);
  assert.equal(sniff(b, 'article-music.wav'), 'wav');
  assert.equal(isPublicMediaType('audio/wav'), true);
});
