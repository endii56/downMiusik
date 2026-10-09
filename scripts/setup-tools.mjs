import { mkdir, access, readFile, rm, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import path from 'node:path';

const toolsDir = path.resolve('tools');
const isWindows = process.platform === 'win32';
const target = path.join(toolsDir, isWindows ? 'yt-dlp.exe' : 'yt-dlp');
await mkdir(toolsDir, { recursive: true });
// El asset llamado `yt-dlp` es un script Python; en Railway necesitamos el
// binario standalone para no depender de que Python exista en Railpack.
if (!isWindows) {
  try {
    const header = (await readFile(target, { encoding: 'utf8' })).slice(0, 80);
    if (header.startsWith('#!/usr/bin/env python') || header.startsWith('#!/usr/bin/python')) await rm(target, { force: true });
  } catch { /* Se descargará si todavía no existe. */ }
}
try {
  await access(target);
  console.log('yt-dlp ya está instalado.');
} catch {
  const url = isWindows
    ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
    : `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux'}`;
  console.log('Descargando yt-dlp…');
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`No se pudo descargar yt-dlp (${response.status})`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target));
  if (process.platform !== 'win32') await import('node:fs/promises').then(fs => fs.chmod(target, 0o755));
  console.log('yt-dlp instalado.');
}
await writeFile(path.join(toolsDir, '.ready'), new Date().toISOString());
