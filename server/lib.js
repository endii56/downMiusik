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

export function friendlyError(value) {
  const message = String(value || '').trim();
  const lower = message.toLowerCase();
  if (/not a bot|captcha|cookies?-from-browser|too many requests|\bhttp error 429\b|\b429\b/.test(lower)) return 'YouTube ha bloqueado temporalmente las peticiones. Inténtalo de nuevo más tarde; estos bloqueos suelen desaparecer con el tiempo.';
  if (/sign in to confirm|login required|private video|members-only|this video is unavailable|video unavailable|has been removed|does not exist/.test(lower)) return 'YouTube no permite acceder a este vídeo. Puede ser privado, estar eliminado o requerir iniciar sesión.';
  if (/age-restricted|confirm your age|inappropriate for some users/.test(lower)) return 'Este vídeo tiene una restricción de edad y no se puede procesar desde el servidor.';
  if (/not available in your country|geo.?restrict|country restriction/.test(lower)) return 'Este vídeo no está disponible en la región del servidor.';
  if (/timed? ?out|timeout|network is unreachable|connection (?:reset|refused)|temporary failure|name or service not known|fetch failed/.test(lower)) return 'No se ha podido conectar con YouTube. Comprueba la conexión e inténtalo de nuevo más tarde.';
  if (/ffmpeg.*not found|missing.*ffmpeg|no such file.*ffmpeg/.test(lower)) return 'El servidor no tiene FFmpeg disponible. Revisa la instalación de herramientas del despliegue.';
  if (/yt.?dlp.*not found|no se encontró el audio|no audio/.test(lower)) return 'No se ha podido obtener un audio compatible de este enlace.';
  return message || 'No se ha podido completar la operación. Inténtalo de nuevo.';
}

export function safeFilename(value) {
  const clean = safeText(value).replace(/[<>:"/\\|?*]/g, '').replace(/[. ]+$/g, '').trim();
  return clean || 'downmiusik';
}

export function isInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

export function getPlaylistContext(value) {
  const url = new URL(normalizeYouTubeUrl(value));
  const id = url.searchParams.get('list');
  return id ? { id: safeText(id, 100), url: `https://www.youtube.com/playlist?list=${encodeURIComponent(id)}` } : null;
}

export function normalizeQuality(value) {
  return ['v0', '320', '192'].includes(value) ? value : 'v0';
}

export function coverExtension(mime) {
  return { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[String(mime || '').toLowerCase()] || null;
}

export function mapVideoInfo(info, fallbackUrl) {
  return {
    id: info.id,
    url: info.webpage_url || fallbackUrl,
    title: info.track || info.title || '',
    artist: info.artist || info.creator || info.uploader || '',
    album: info.album || '',
    year: String(info.release_year || info.release_date || info.upload_date || '').slice(0, 4),
    genre: Array.isArray(info.genres) ? info.genres[0] || '' : info.genre || '',
    thumbnail: info.thumbnail || '', duration: info.duration || 0,
    uploader: info.uploader || info.channel || '', playlist: getPlaylistContext(fallbackUrl)
  };
}

const politeArgs = ['--sleep-requests', '1', '--sleep-interval', '1', '--max-sleep-interval', '2'];

export function buildSingleDownloadArgs({ url, output, ffmpegPath, maxFileSize = '750M' }) {
  return ['-f', 'bestaudio/best', '--no-playlist', '--windows-filenames', '--max-filesize', maxFileSize, '--ffmpeg-location', ffmpegPath,
    ...politeArgs, '--write-thumbnail', '--convert-thumbnails', 'jpg', '-o', output, url];
}

export function buildPlaylistDownloadArgs({ url, output, ffmpegPath, quality }) {
  const audioQuality = normalizeQuality(quality) === 'v0' ? '0' : `${normalizeQuality(quality)}K`;
  return ['--yes-playlist', '--playlist-end', '200', '--windows-filenames', '--no-warnings', '--ffmpeg-location', ffmpegPath,
    ...politeArgs, '-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', audioQuality,
    '--write-thumbnail', '--convert-thumbnails', 'jpg', '--embed-thumbnail', '--embed-metadata', '-o', output, url];
}

export function planCleanPlaylistNames(names) {
  const used = new Set();
  return [...names].sort((a, b) => a.localeCompare(b)).map(source => {
    const extension = path.extname(source);
    const originalStem = path.basename(source, extension);
    const stem = originalStem.replace(/ \[[A-Za-z0-9_-]{6,20}\]$/, '') || 'canción';
    let name = `${stem}${extension}`;
    let copy = 2;
    while (used.has(name.toLocaleLowerCase())) name = `${stem} (${copy++})${extension}`;
    used.add(name.toLocaleLowerCase());
    return { source, name };
  });
}

export function parseDownloadProgress(text) {
  const match = String(text).match(/\[download\]\s+([\d.]+)%/);
  return match ? Math.min(82, 2 + Number(match[1]) * 0.8) : null;
}

export function parsePlaylistProgress(text) {
  const match = String(text).match(/Downloading item (\d+) of (\d+)/i);
  if (!match || Number(match[2]) <= 0) return null;
  return { current: Number(match[1]), total: Number(match[2]), progress: Math.max(2, Math.round(Number(match[1]) / Number(match[2]) * 96)) };
}

export function clampPosition(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(100, Math.max(0, number)) : 50;
}

export function buildCoverCropFilter(x = 50, y = 50) {
  const px = clampPosition(x) / 100;
  const py = clampPosition(y) / 100;
  return `crop=min(iw\\,ih):min(iw\\,ih):(iw-min(iw\\,ih))*${px}:(ih-min(iw\\,ih))*${py},scale=1200:1200`;
}
