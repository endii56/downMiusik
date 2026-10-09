import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeYouTubeUrl, safeFilename, safeText } from '../server/lib.js';

test('acepta URLs oficiales de YouTube', () => {
  assert.match(normalizeYouTubeUrl('https://youtu.be/abc123'), /youtu\.be/);
  assert.match(normalizeYouTubeUrl('https://music.youtube.com/watch?v=abc'), /music\.youtube\.com/);
});
test('rechaza hosts parecidos y protocolos inseguros', () => {
  assert.throws(() => normalizeYouTubeUrl('https://youtube.com.evil.test/watch?v=x'));
  assert.throws(() => normalizeYouTubeUrl('file:///etc/passwd'));
});
test('limpia texto y nombres de archivo', () => {
  assert.equal(safeText('hola\u0000mundo'), 'hola mundo');
  assert.equal(safeFilename('Artista: tema?'), 'Artista tema');
});
