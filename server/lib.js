import path from 'node:path';

export function normalizeYouTubeUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('El enlace no es válido.'); }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const allowed = ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'];
  if (!allowed.includes(host) || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Solo se admiten enlaces de YouTube.');
  }
  return url.toString();
}

export function safeText(value, max = 180) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

export function safeFilename(value) {
  const clean = safeText(value).replace(/[<>:"/\\|?*]/g, '').replace(/[. ]+$/g, '').trim();
  return clean || 'downmiusik';
}

export function isInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}
