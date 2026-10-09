import test from 'node:test';
import assert from 'node:assert/strict';
import { clientKey, signSession, verifySession } from '../server/security.js';

const secret = 'a-secret-long-enough-for-production-use';

test('firma y verifica una sesión anónima', () => {
  const id = '123e4567-e89b-12d3-a456-426614174000';
  const cookie = `${id}.${signSession(id, secret)}`;
  assert.equal(verifySession(cookie, secret), id);
  assert.equal(verifySession(`${cookie}tampered`, secret), null);
});

test('la clave combina IP y sesión sin exponer ninguno', () => {
  const request = { ip: '203.0.113.4', sessionId: '123e4567-e89b-12d3-a456-426614174000' };
  const key = clientKey(request, secret);
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.notEqual(key, clientKey({ ...request, sessionId: '223e4567-e89b-12d3-a456-426614174000' }, secret));
  assert.equal(clientKey(request, secret, true), clientKey({ ...request, sessionId: 'different' }, secret, true));
});
