import crypto from 'node:crypto';
import { ipKeyGenerator } from 'express-rate-limit';

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(value => value.trim()).filter(Boolean).map(value => {
    const index = value.indexOf('=');
    return index < 0 ? [value, ''] : [value.slice(0, index), decodeURIComponent(value.slice(index + 1))];
  }));
}

export function signSession(id, secret) {
  return crypto.createHmac('sha256', secret).update(id).digest('base64url');
}

export function verifySession(value, secret) {
  const [id, signature] = String(value || '').split('.');
  if (!/^[a-f0-9-]{36}$/i.test(id || '') || !signature) return null;
  const expected = signSession(id, secret);
  const left = Buffer.from(signature); const right = Buffer.from(expected);
  return left.length === right.length && crypto.timingSafeEqual(left, right) ? id : null;
}

export function sessionMiddleware({ secret, secure }) {
  return (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    let id = verifySession(cookies.downmiusik_sid, secret);
    if (!id) {
      id = crypto.randomUUID();
      const value = `${id}.${signSession(id, secret)}`;
      res.append('Set-Cookie', `downmiusik_sid=${encodeURIComponent(value)}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`);
    }
    req.sessionId = id;
    next();
  };
}

export function clientKey(req, secret, ipOnly = false) {
  const ip = ipKeyGenerator(req.ip || req.socket?.remoteAddress || 'unknown', 56);
  const value = ipOnly ? ip : `${ip}|${req.sessionId || 'no-session'}`;
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export function sameOriginMutation(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  try { if (new URL(origin).host === req.get('host')) return next(); } catch { /* Se rechaza debajo. */ }
  res.status(403).json({ error: 'Origen de la petición no permitido.' });
}
