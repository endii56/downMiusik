import express from 'express';
import multer from 'multer';
import { spawn } from 'node:child_process';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import ffmpegPath from 'ffmpeg-static';
import { fileURLToPath } from 'node:url';
import { normalizeYouTubeUrl, safeFilename, safeText, isInside } from './lib.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const jobsDir = path.join(dataDir, 'jobs');
const coversDir = path.join(dataDir, 'covers');
const toolsDir = path.join(root, 'tools');
const ytdlp = path.join(toolsDir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
await Promise.all([mkdir(jobsDir, { recursive: true }), mkdir(coversDir, { recursive: true })]);

const app = express();
const jobs = new Map();
const queue = [];
let working = false;
let youtubeChain = Promise.resolve();
let lastYoutubeStart = 0;
app.use(express.json({ limit: '64kb' }));
const uploadCover = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, done) { done(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)); }
});

function run(bin, args, { onData } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true, shell: false });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { const text = chunk.toString(); stdout += text; onData?.(text); });
    child.stderr.on('data', chunk => { const text = chunk.toString(); stderr += text; onData?.(text); });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(stderr.split('\n').filter(Boolean).at(-1) || `Proceso terminado con código ${code}`)));
  });
}

// Serializa cualquier contacto con YouTube y deja una pausa entre arranques.
// Así, varios clics o pestañas no generan ráfagas de peticiones desde la IP local.
function runYtDlp(args, options) {
  const task = youtubeChain.then(async () => {
    const waitMs = Math.max(0, 5_000 - (Date.now() - lastYoutubeStart));
    if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
    lastYoutubeStart = Date.now();
    return run(ytdlp, args, options);
  });
  youtubeChain = task.catch(() => {});
  return task;
}

app.get('/api/health', async (_req, res) => {
  let toolsReady = true;
  try { await Promise.all([stat(ytdlp), stat(ffmpegPath)]); } catch { toolsReady = false; }
  res.json({ ok: true, toolsReady, queue: queue.length, busy: working });
});

app.post('/api/inspect', async (req, res) => {
  try {
    const url = normalizeYouTubeUrl(req.body.url);
    await stat(ytdlp).catch(() => { throw new Error('Falta yt-dlp. Ejecuta npm run setup.'); });
    const { stdout } = await runYtDlp(['--dump-single-json', '--skip-download', '--no-playlist', '--no-warnings', url]);
    const info = JSON.parse(stdout);
    const sourceUrl = new URL(url);
    const playlistId = sourceUrl.searchParams.get('list');
    res.json({
      id: info.id,
      url: info.webpage_url || url,
      title: info.track || info.title || '',
      artist: info.artist || info.creator || info.uploader || '',
      album: info.album || '',
      year: (info.release_year || info.release_date || info.upload_date || '').toString().slice(0, 4),
      genre: Array.isArray(info.genres) ? info.genres[0] || '' : info.genre || '',
      thumbnail: info.thumbnail || '',
      duration: info.duration || 0,
      uploader: info.uploader || info.channel || '',
      playlist: playlistId ? { id: safeText(playlistId, 100), url: `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}` } : null
    });
  } catch (error) { res.status(400).json({ error: safeText(error.message, 400) }); }
});

app.post('/api/covers', uploadCover.single('cover'), async (req, res) => {
  try {
    if (!req.file) throw new Error('Selecciona una imagen JPG, PNG o WebP de hasta 10 MB.');
    const id = crypto.randomUUID();
    const extension = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[req.file.mimetype];
    await writeFile(path.join(coversDir, `${id}${extension}`), req.file.buffer);
    res.status(201).json({ id });
  } catch (error) { res.status(400).json({ error: safeText(error.message, 300) }); }
});

app.post('/api/playlists/inspect', async (req, res) => {
  try {
    const url = normalizeYouTubeUrl(req.body.url);
    if (!new URL(url).searchParams.get('list')) throw new Error('El enlace no contiene una playlist.');
    const { stdout } = await runYtDlp(['--flat-playlist', '--dump-single-json', '--yes-playlist', '--playlist-end', '200', '--no-warnings', url]);
    const info = JSON.parse(stdout);
    res.json({ title: safeText(info.title || 'Playlist'), count: Math.min(info.playlist_count || info.entries?.length || 0, 200) });
  } catch (error) { res.status(400).json({ error: safeText(error.message, 400) }); }
});

app.post('/api/jobs', (req, res) => {
  try {
    const input = req.body;
    const url = normalizeYouTubeUrl(input.url);
    if (queue.length >= 5) throw new Error('La cola está llena. Espera a que termine alguna descarga.');
    const id = crypto.randomUUID();
    const job = {
      id, status: 'queued', phase: 'En cola', progress: 0, createdAt: Date.now(), url,
      mode: input.mode === 'playlist' ? 'playlist' : 'single',
      metadata: {
        title: safeText(input.title), artist: safeText(input.artist), album: safeText(input.album),
        albumArtist: safeText(input.albumArtist), year: safeText(input.year, 4), genre: safeText(input.genre),
        track: safeText(input.track, 8), cover: String(input.cover || ''), coverUploadId: safeText(input.coverUploadId, 80)
      },
      quality: ['v0', '320', '192'].includes(input.quality) ? input.quality : 'v0'
    };
    jobs.set(id, job); queue.push(job); processQueue();
    res.status(202).json({ id });
  } catch (error) { res.status(400).json({ error: safeText(error.message, 400) }); }
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Trabajo no encontrado.' });
  res.json({ id: job.id, status: job.status, phase: job.phase, progress: job.progress, error: job.error, files: job.files });
});

app.get('/api/jobs/:id/files/:index', async (req, res) => {
  const job = jobs.get(req.params.id);
  const entry = job?.files?.[Number(req.params.index)];
  if (!job || job.status !== 'done' || !entry || !isInside(path.join(jobsDir, job.id), entry.path)) return res.status(404).json({ error: 'Archivo no disponible.' });
  res.download(entry.path, entry.name);
});

app.get('/api/jobs/:id/file', async (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || job.status !== 'done' || !job.file || !isInside(jobsDir, job.file)) return res.status(404).json({ error: 'Archivo no disponible.' });
  res.download(job.file, path.basename(job.file));
});

async function processQueue() {
  if (working || queue.length === 0) return;
  working = true;
  const job = queue.shift();
  try { await processJob(job); } catch (error) {
    job.status = 'error'; job.phase = 'Ha ocurrido un error'; job.error = safeText(error.message, 500);
  } finally { working = false; processQueue(); }
}

async function processJob(job) {
  if (job.mode === 'playlist') return processPlaylistJob(job);
  job.status = 'working'; job.phase = 'Descargando el mejor audio'; job.progress = 2;
  const dir = path.join(jobsDir, job.id); await mkdir(dir, { recursive: true });
  const output = path.join(dir, 'source.%(ext)s');
  await runYtDlp([
    '-f', 'bestaudio/best', '--no-playlist', '--max-filesize', '750M',
    '--ffmpeg-location', ffmpegPath,
    '--sleep-requests', '1', '--sleep-interval', '1', '--max-sleep-interval', '2',
    '--write-thumbnail', '--convert-thumbnails', 'jpg', '-o', output, job.url
  ], {
    onData(text) { const match = text.match(/\[download\]\s+([\d.]+)%/); if (match) job.progress = Math.min(82, 2 + Number(match[1]) * 0.8); }
  });
  const files = await readdir(dir);
  const audioName = files.find(name => !/\.(jpe?g|png|webp|part|ytdl)$/i.test(name));
  let coverName = files.find(name => /\.(jpe?g|png|webp)$/i.test(name));
  if (!audioName) throw new Error('No se encontró el audio descargado.');
  if (job.metadata.coverUploadId) {
    const uploaded = (await readdir(coversDir)).find(name => name.startsWith(`${job.metadata.coverUploadId}.`));
    if (uploaded) {
      const customCover = path.join(dir, `custom${path.extname(uploaded)}`);
      await import('node:fs/promises').then(fs => fs.copyFile(path.join(coversDir, uploaded), customCover));
      coverName = path.basename(customCover);
      await rm(path.join(coversDir, uploaded), { force: true });
    }
  }
  if (job.metadata.cover) {
    try {
      const coverUrl = new URL(job.metadata.cover);
      const allowedCoverHosts = ['i.ytimg.com', 'img.youtube.com', 'lh3.googleusercontent.com'];
      if (coverUrl.protocol === 'https:' && allowedCoverHosts.includes(coverUrl.hostname.toLowerCase())) {
        const response = await fetch(coverUrl, { signal: AbortSignal.timeout(12_000) });
        const type = response.headers.get('content-type') || '';
        if (response.ok && type.startsWith('image/')) {
          const customCover = path.join(dir, 'custom-cover.jpg');
          await writeFile(customCover, Buffer.from(await response.arrayBuffer()));
          coverName = path.basename(customCover);
        }
      }
    } catch { /* Conserva la miniatura descargada como alternativa segura. */ }
  }
  job.phase = 'Creando MP3 y escribiendo etiquetas'; job.progress = 86;
  const finalName = `${safeFilename([job.metadata.artist, job.metadata.title].filter(Boolean).join(' - '))}.mp3`;
  const finalPath = path.join(dir, finalName);
  const args = ['-y', '-i', path.join(dir, audioName)];
  if (coverName) args.push('-i', path.join(dir, coverName), '-map', '0:a:0', '-map', '1:v:0', '-c:v', 'mjpeg', '-disposition:v:0', 'attached_pic');
  else args.push('-map', '0:a:0');
  args.push('-c:a', 'libmp3lame');
  if (job.quality === 'v0') args.push('-q:a', '0'); else args.push('-b:a', `${job.quality}k`);
  const tags = { title: job.metadata.title, artist: job.metadata.artist, album: job.metadata.album, album_artist: job.metadata.albumArtist, date: job.metadata.year, genre: job.metadata.genre, track: job.metadata.track };
  for (const [key, value] of Object.entries(tags)) if (value) args.push('-metadata', `${key}=${value}`);
  args.push('-id3v2_version', '3', finalPath);
  await run(ffmpegPath, args);
  job.file = finalPath; job.status = 'done'; job.phase = 'Tu MP3 está listo'; job.progress = 100;
  for (const name of await readdir(dir)) if (name !== finalName) await rm(path.join(dir, name), { force: true });
}

async function processPlaylistJob(job) {
  job.status = 'working'; job.phase = 'Preparando la playlist'; job.progress = 1;
  const dir = path.join(jobsDir, job.id); await mkdir(dir, { recursive: true });
  const audioQuality = job.quality === 'v0' ? '0' : `${job.quality}K`;
  await runYtDlp([
    '--yes-playlist', '--playlist-end', '200', '--no-warnings',
    '--ffmpeg-location', ffmpegPath, '--sleep-requests', '1', '--sleep-interval', '1', '--max-sleep-interval', '2',
    '-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', audioQuality,
    '--write-thumbnail', '--convert-thumbnails', 'jpg', '--embed-thumbnail', '--embed-metadata',
    '-o', path.join(dir, '%(playlist_index)03d - %(title).160B.%(ext)s'), job.url
  ], { onData(text) {
    const item = text.match(/Downloading item (\d+) of (\d+)/i);
    if (item) { job.phase = `Procesando canción ${item[1]} de ${item[2]}`; job.progress = Math.max(2, Math.round(Number(item[1]) / Number(item[2]) * 96)); }
  }});
  const names = (await readdir(dir)).filter(name => name.toLowerCase().endsWith('.mp3')).sort();
  if (!names.length) throw new Error('No se generó ningún MP3 de la playlist.');
  job.files = names.map(name => ({ name, path: path.join(dir, name) }));
  job.status = 'done'; job.phase = `${names.length} canciones listas`; job.progress = 100;
}

setInterval(async () => {
  const cutoff = Date.now() - 6 * 60 * 60 * 1000;
  for (const [id, job] of jobs) if (job.createdAt < cutoff && job.status !== 'working') {
    jobs.delete(id); await rm(path.join(jobsDir, id), { recursive: true, force: true });
  }
}, 30 * 60 * 1000).unref();

app.use(express.static(path.join(root, 'dist')));
app.use((_req, res) => res.sendFile(path.join(root, 'dist', 'index.html')));
app.listen(4174, '127.0.0.1', () => console.log('downMiusik listo en http://127.0.0.1:4174'));
