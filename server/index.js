import express from 'express';
import multer from 'multer';
import archiver from 'archiver';
import { spawn } from 'node:child_process';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import ffmpegPath from 'ffmpeg-static';
import { fileURLToPath } from 'node:url';
import { buildCoverCropFilter, buildPlaylistDownloadArgs, buildSingleDownloadArgs, clampPosition, coverExtension, getPlaylistContext, isInside, mapVideoInfo, normalizeQuality, normalizeYouTubeUrl, parseDownloadProgress, parsePlaylistProgress, planCleanPlaylistNames, safeFilename, safeText } from './lib.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Nunca procesa medios dentro del repositorio: OneDrive, antivirus e indexadores
// pueden bloquear el renombrado de los archivos temporales de yt-dlp en Windows.
const runtimeDir = process.env.DOWNMIUSIK_TEMP_DIR
  ? path.resolve(process.env.DOWNMIUSIK_TEMP_DIR)
  : path.join(os.tmpdir(), 'downmiusik-runtime');
const jobsDir = path.join(runtimeDir, 'jobs');
const coversDir = path.join(runtimeDir, 'covers');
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

function abortError() { const error = new Error('Operación cancelada.'); error.name = 'AbortError'; return error; }

function stopProcess(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, shell: false });
  else child.kill('SIGTERM');
}

function run(bin, args, { onData, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const child = spawn(bin, args, { windowsHide: true, shell: false });
    let stdout = '', stderr = '';
    let cancelled = false;
    const abort = () => { cancelled = true; stopProcess(child); };
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', chunk => { const text = chunk.toString(); stdout += text; onData?.(text); });
    child.stderr.on('data', chunk => { const text = chunk.toString(); stderr += text; onData?.(text); });
    child.on('error', reject);
    child.on('close', code => {
      signal?.removeEventListener('abort', abort);
      if (cancelled || signal?.aborted) reject(abortError());
      else if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr.split('\n').filter(Boolean).at(-1) || `Proceso terminado con código ${code}`));
    });
  });
}

// Serializa cualquier contacto con YouTube y deja una pausa entre arranques.
// Así, varios clics o pestañas no generan ráfagas de peticiones desde la IP local.
function runYtDlp(args, options) {
  const task = youtubeChain.then(async () => {
    if (options?.signal?.aborted) throw abortError();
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
    res.json(mapVideoInfo(JSON.parse(stdout), url));
  } catch (error) { res.status(400).json({ error: safeText(error.message, 400) }); }
});

app.post('/api/covers', uploadCover.single('cover'), async (req, res) => {
  try {
    if (!req.file) throw new Error('Selecciona una imagen JPG, PNG o WebP de hasta 10 MB.');
    const id = crypto.randomUUID();
    const extension = coverExtension(req.file.mimetype);
    await writeFile(path.join(coversDir, `${id}${extension}`), req.file.buffer);
    res.status(201).json({ id });
  } catch (error) { res.status(400).json({ error: safeText(error.message, 300) }); }
});

app.delete('/api/covers/:id', async (req, res) => {
  const id = safeText(req.params.id, 80);
  const uploaded = (await readdir(coversDir)).find(name => name.startsWith(`${id}.`));
  if (uploaded) await rm(path.join(coversDir, uploaded), { force: true });
  res.status(204).end();
});

app.post('/api/playlists/inspect', async (req, res) => {
  try {
    const url = normalizeYouTubeUrl(req.body.url);
    if (!getPlaylistContext(url)) throw new Error('El enlace no contiene una playlist.');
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
    const controller = new AbortController();
    const job = {
      id, status: 'queued', phase: 'En cola', progress: 0, createdAt: Date.now(), url,
      controller, playlistTitle: safeText(input.playlistTitle || 'Playlist'),
      mode: input.mode === 'playlist' ? 'playlist' : 'single',
      metadata: {
        title: safeText(input.title), artist: safeText(input.artist), album: safeText(input.album),
        albumArtist: safeText(input.albumArtist), year: safeText(input.year, 4), genre: safeText(input.genre),
        track: safeText(input.track, 8), cover: String(input.cover || ''), coverUploadId: safeText(input.coverUploadId, 80),
        coverX: clampPosition(input.coverX), coverY: clampPosition(input.coverY)
      },
      quality: normalizeQuality(input.quality)
    };
    jobs.set(id, job); queue.push(job); processQueue();
    res.status(202).json({ id });
  } catch (error) { res.status(400).json({ error: safeText(error.message, 400) }); }
});

app.post('/api/jobs/:id/cancel', async (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Trabajo no encontrado.' });
  if (['done', 'error', 'cancelled'].includes(job.status)) return res.json({ status: job.status });
  const queuedIndex = queue.indexOf(job);
  if (queuedIndex >= 0) queue.splice(queuedIndex, 1);
  job.status = 'cancelled'; job.phase = 'Descarga cancelada'; job.controller.abort();
  await rm(path.join(jobsDir, job.id), { recursive: true, force: true }).catch(() => {});
  res.json({ status: 'cancelled' });
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Trabajo no encontrado.' });
  res.json({ id: job.id, status: job.status, phase: job.phase, progress: job.progress, error: job.error, files: job.files });
});

app.get('/api/jobs/:id/archive', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || job.status !== 'done' || job.mode !== 'playlist' || !job.files?.length) return res.status(404).json({ error: 'ZIP no disponible.' });
  res.attachment(`${safeFilename(job.playlistTitle)}.zip`);
  const archive = archiver('zip', { zlib: { level: 0 } });
  archive.on('error', error => { if (!res.headersSent) res.status(500).json({ error: safeText(error.message) }); else res.destroy(error); });
  archive.pipe(res);
  for (const entry of job.files) if (isInside(path.join(jobsDir, job.id), entry.path)) archive.file(entry.path, { name: entry.name });
  archive.finalize();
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
    if (error.name === 'AbortError' || job.controller.signal.aborted) {
      job.status = 'cancelled'; job.phase = 'Descarga cancelada'; job.error = undefined;
      await rm(path.join(jobsDir, job.id), { recursive: true, force: true }).catch(() => {});
    } else { job.status = 'error'; job.phase = 'Ha ocurrido un error'; job.error = safeText(error.message, 500); }
  } finally { working = false; processQueue(); }
}

async function processJob(job) {
  if (job.mode === 'playlist') return processPlaylistJob(job);
  job.status = 'working'; job.phase = 'Descargando el mejor audio'; job.progress = 2;
  const dir = path.join(jobsDir, job.id); await mkdir(dir, { recursive: true });
  const output = path.join(dir, 'source.%(ext)s');
  await runYtDlp(buildSingleDownloadArgs({ url: job.url, output, ffmpegPath }), {
    signal: job.controller.signal,
    onData(text) { const progress = parseDownloadProgress(text); if (progress !== null) job.progress = progress; }
  });
  const files = await readdir(dir);
  const audioName = files.find(name => !/\.(jpe?g|png|webp|part|ytdl)$/i.test(name));
  let coverName = files.find(name => /\.(jpe?g|png|webp)$/i.test(name));
  if (!audioName) throw new Error('No se encontró el audio descargado.');
  let customUpload = false;
  if (job.metadata.coverUploadId) {
    const uploaded = (await readdir(coversDir)).find(name => name.startsWith(`${job.metadata.coverUploadId}.`));
    if (uploaded) {
      const customCover = path.join(dir, `custom${path.extname(uploaded)}`);
      await import('node:fs/promises').then(fs => fs.copyFile(path.join(coversDir, uploaded), customCover));
      coverName = path.basename(customCover);
      customUpload = true;
      await rm(path.join(coversDir, uploaded), { force: true });
    }
  }
  if (customUpload && coverName) {
    const croppedCover = path.join(dir, 'cover-square.jpg');
    await run(ffmpegPath, ['-y', '-i', path.join(dir, coverName), '-vf', buildCoverCropFilter(job.metadata.coverX, job.metadata.coverY), '-frames:v', '1', '-q:v', '2', croppedCover], { signal: job.controller.signal });
    coverName = path.basename(croppedCover);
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
  await run(ffmpegPath, args, { signal: job.controller.signal });
  job.file = finalPath; job.status = 'done'; job.phase = 'Tu MP3 está listo'; job.progress = 100;
  for (const name of await readdir(dir)) if (name !== finalName) await rm(path.join(dir, name), { force: true });
}

async function processPlaylistJob(job) {
  job.status = 'working'; job.phase = 'Preparando la playlist'; job.progress = 1;
  const dir = path.join(jobsDir, job.id); await mkdir(dir, { recursive: true });
  await runYtDlp(buildPlaylistDownloadArgs({ url: job.url, output: path.join(dir, '%(title).160B [%(id)s].%(ext)s'), ffmpegPath, quality: job.quality }), { signal: job.controller.signal, onData(text) {
    const item = parsePlaylistProgress(text);
    if (item) { job.phase = `Procesando canción ${item.current} de ${item.total}`; job.progress = item.progress; }
  }});
  const generated = (await readdir(dir)).filter(name => name.toLowerCase().endsWith('.mp3'));
  if (!generated.length) throw new Error('No se generó ningún MP3 de la playlist.');
  const cleanPlan = planCleanPlaylistNames(generated);
  for (const entry of cleanPlan) if (entry.source !== entry.name) await rename(path.join(dir, entry.source), path.join(dir, entry.name));
  job.files = cleanPlan.map(entry => ({ name: entry.name, path: path.join(dir, entry.name) }));
  job.status = 'done'; job.phase = `${cleanPlan.length} canciones listas`; job.progress = 100;
}

setInterval(async () => {
  const cutoff = Date.now() - 6 * 60 * 60 * 1000;
  for (const [id, job] of jobs) if (job.createdAt < cutoff && job.status !== 'working') {
    jobs.delete(id); await rm(path.join(jobsDir, id), { recursive: true, force: true });
  }
}, 30 * 60 * 1000).unref();

app.use(express.static(path.join(root, 'dist')));
app.use((_req, res) => res.sendFile(path.join(root, 'dist', 'index.html')));
const port = Number(process.env.PORT) || 4174;
const host = process.env.HOST || '127.0.0.1';
app.listen(port, host, () => console.log(`downMiusik listo en http://${host}:${port}`));
