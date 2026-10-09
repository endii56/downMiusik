import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig } from '../server/config.js';

test('habilita playlists localmente y usa límites cómodos de desarrollo', () => {
  const config = buildConfig({});
  assert.equal(config.playlistsEnabled, true);
  assert.equal(config.production, false);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.maxDurationSeconds, 180 * 60);
});

test('Railway deshabilita playlists por defecto y escucha públicamente', () => {
  const config = buildConfig({ RAILWAY_ENVIRONMENT_ID: 'production', SESSION_SECRET: 'x'.repeat(32) });
  assert.equal(config.playlistsEnabled, false);
  assert.equal(config.production, true);
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.maxDurationSeconds, 20 * 60);
});

test('ENABLE_PLAYLISTS permite cambiar el flag de Railway', () => {
  const config = buildConfig({ RAILWAY_SERVICE_ID: 'service', SESSION_SECRET: 'x'.repeat(32), ENABLE_PLAYLISTS: 'true' });
  assert.equal(config.playlistsEnabled, true);
});

test('producción exige un secreto largo', () => {
  assert.throws(() => buildConfig({ NODE_ENV: 'production', SESSION_SECRET: 'short' }), /SESSION_SECRET/);
});

test('limita valores configurables a rangos seguros', () => {
  const config = buildConfig({ MAX_VIDEO_DURATION_MINUTES: '9999', MAX_QUEUE_SIZE: '0', JOB_TTL_MINUTES: '2', MAX_FILE_SIZE: 'not-valid' });
  assert.equal(config.maxDurationSeconds, 720 * 60);
  assert.equal(config.maxQueueSize, 1);
  assert.equal(config.jobTtlMs, 5 * 60_000);
  assert.equal(config.maxFileSize, '750M');
});
