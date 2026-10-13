import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  buildCoverCropFilter, buildPlaylistDownloadArgs, buildSingleDownloadArgs, clampPosition, coverExtension, friendlyError, getPlaylistContext,
  isInside, mapVideoInfo, normalizeQuality, normalizeYouTubeUrl, parseDownloadProgress,
  parsePlaylistProgress, planCleanPlaylistNames, safeFilename, safeText
} from '../server/lib.js';

test('convierte errores técnicos de YouTube en feedback útil', () => {
  assert.match(friendlyError("Sign in to confirm you're not a bot. Use --cookies-from-browser"), /bloqueado temporalmente/);
  assert.match(friendlyError('This video is unavailable'), /no permite acceder/);
  assert.match(friendlyError('HTTP Error 429: Too Many Requests'), /bloqueado temporalmente/);
  assert.match(friendlyError('connection reset by peer'), /conectar con YouTube/);
  assert.equal(friendlyError('El vídeo supera el límite de 20 minutos.'), 'El vídeo supera el límite de 20 minutos.');
});

test('acepta las variantes oficiales de URLs de YouTube', () => {
  for (const url of [
    'https://youtube.com/watch?v=abc123', 'https://www.youtube.com/watch?v=abc123',
    'https://m.youtube.com/watch?v=abc123', 'https://music.youtube.com/watch?v=abc123', 'https://youtu.be/abc123'
  ]) assert.doesNotThrow(() => normalizeYouTubeUrl(url));
});

test('rechaza dominios parecidos, protocolos locales y entradas inválidas', () => {
  for (const url of ['https://youtube.com.evil.test/watch?v=x', 'https://notyoutube.com/watch?v=x', 'file:///etc/passwd', 'javascript:alert(1)', 'no es una url']) {
    assert.throws(() => normalizeYouTubeUrl(url));
  }
});

test('detecta el contexto de playlist y construye una URL canónica', () => {
  assert.deepEqual(getPlaylistContext('https://www.youtube.com/watch?v=x&list=PL_123&index=4'), {
    id: 'PL_123', url: 'https://www.youtube.com/playlist?list=PL_123'
  });
  assert.equal(getPlaylistContext('https://youtu.be/abc123'), null);
});

test('limpia controles, limita longitud y crea nombres válidos', () => {
  assert.equal(safeText(' hola\u0000mundo\n '), 'hola mundo');
  assert.equal(safeText('abcdefgh', 4), 'abcd');
  assert.equal(safeFilename('Artista: tema? <live>.'), 'Artista tema live');
  assert.equal(safeFilename('...'), 'downmiusik');
});

test('impide servir archivos situados fuera del directorio de trabajos', () => {
  const parent = path.resolve('data/jobs');
  assert.equal(isInside(parent, path.join(parent, 'id', 'tema.mp3')), true);
  assert.equal(isInside(parent, path.resolve('data', 'secreto.txt')), false);
  assert.equal(isInside(parent, parent), false);
});

test('normaliza calidades y tipos de portada admitidos', () => {
  assert.equal(normalizeQuality('v0'), 'v0'); assert.equal(normalizeQuality('320'), '320');
  assert.equal(normalizeQuality('192'), '192'); assert.equal(normalizeQuality('999'), 'v0');
  assert.equal(coverExtension('image/jpeg'), '.jpg'); assert.equal(coverExtension('image/png'), '.png');
  assert.equal(coverExtension('image/webp'), '.webp'); assert.equal(coverExtension('image/jpg'), '.jpg'); assert.equal(coverExtension('image/svg+xml'), null);
});

test('prioriza metadatos musicales y conserva la playlist del enlace original', () => {
  const result = mapVideoInfo({
    id: 'abc', title: 'Título del vídeo', track: 'Canción', artist: 'Artista', uploader: 'Canal',
    album: 'Disco', release_date: '20240408', genres: ['Pop', 'Dance'], thumbnail: 'https://i.ytimg.com/x.jpg', duration: 123
  }, 'https://youtube.com/watch?v=abc&list=PL_TEST');
  assert.equal(result.title, 'Canción'); assert.equal(result.artist, 'Artista'); assert.equal(result.year, '2024');
  assert.equal(result.genre, 'Pop'); assert.equal(result.playlist.id, 'PL_TEST');
});

test('genera una descarga individual limitada y sin playlist', () => {
  const args = buildSingleDownloadArgs({ url: 'https://youtu.be/abc', output: 'source.%(ext)s', ffmpegPath: 'ffmpeg-bin' });
  assert.ok(args.includes('--no-playlist')); assert.ok(args.includes('750M')); assert.ok(args.includes('--ffmpeg-location'));
  assert.ok(args.includes('--windows-filenames'));
  assert.equal(args[args.indexOf('--ffmpeg-location') + 1], 'ffmpeg-bin'); assert.equal(args.at(-1), 'https://youtu.be/abc');
});

test('permite configurar el límite de tamaño de descarga', () => {
  const args = buildSingleDownloadArgs({ url: 'https://youtu.be/abcdefghijk', output: 'x', ffmpegPath: 'ffmpeg', maxFileSize: '350M' });
  assert.equal(args[args.indexOf('--max-filesize') + 1], '350M');
});

test('genera una playlist acotada, secuencial y con metadatos', () => {
  const args = buildPlaylistDownloadArgs({ url: 'https://youtube.com/playlist?list=x', output: 'track.%(ext)s', ffmpegPath: 'ffmpeg-bin', quality: '320' });
  assert.ok(args.includes('--yes-playlist')); assert.equal(args[args.indexOf('--playlist-end') + 1], '200');
  assert.ok(args.includes('--windows-filenames'));
  assert.equal(args[args.indexOf('--audio-quality') + 1], '320K'); assert.ok(args.includes('--embed-thumbnail')); assert.ok(args.includes('--embed-metadata'));
});

test('la calidad desconocida de playlist vuelve a VBR máxima', () => {
  const args = buildPlaylistDownloadArgs({ url: 'https://youtube.com/playlist?list=x', output: 'x', ffmpegPath: 'ffmpeg', quality: 'hack' });
  assert.equal(args[args.indexOf('--audio-quality') + 1], '0');
});

test('interpreta progreso individual sin superar el tramo de descarga', () => {
  assert.equal(parseDownloadProgress('[download]  50.0% of 3.00MiB'), 42);
  assert.equal(parseDownloadProgress('[download] 100.0% of 3.00MiB'), 82);
  assert.equal(parseDownloadProgress('texto sin progreso'), null);
});

test('interpreta el avance de una playlist y descarta totales inválidos', () => {
  assert.deepEqual(parsePlaylistProgress('[download] Downloading item 3 of 12'), { current: 3, total: 12, progress: 24 });
  assert.equal(parsePlaylistProgress('Downloading item 1 of 0'), null);
  assert.equal(parsePlaylistProgress('otro mensaje'), null);
});

test('limita el encuadre de portada y genera un recorte cuadrado seguro', () => {
  assert.equal(clampPosition(-20), 0); assert.equal(clampPosition(130), 100);
  assert.equal(clampPosition('no-numérico'), 50);
  const filter = buildCoverCropFilter(25, 75);
  assert.match(filter, /^crop=min\(iw\\,ih\):min\(iw\\,ih\):/);
  assert.ok(filter.includes('*0.25')); assert.ok(filter.includes('*0.75'));
  assert.ok(filter.endsWith('scale=1200:1200'));
});

test('limpia el identificador interno de playlists sin añadir números de pista', () => {
  assert.deepEqual(planCleanPlaylistNames([
    'Tema [abcdefghijk].mp3', 'Otro tema [12345678901].mp3', 'Tema [lmnopqrstuv].mp3'
  ]), [
    { source: 'Otro tema [12345678901].mp3', name: 'Otro tema.mp3' },
    { source: 'Tema [abcdefghijk].mp3', name: 'Tema.mp3' },
    { source: 'Tema [lmnopqrstuv].mp3', name: 'Tema (2).mp3' }
  ]);
});
