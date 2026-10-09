import { mkdir, access, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import path from 'node:path';

const toolsDir = path.resolve('tools');
const target = path.join(toolsDir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
await mkdir(toolsDir, { recursive: true });
try {
  await access(target);
  console.log('yt-dlp ya está instalado.');
} catch {
  const url = process.platform === 'win32'
    ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
    : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';
  console.log('Descargando yt-dlp…');
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`No se pudo descargar yt-dlp (${response.status})`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target));
  if (process.platform !== 'win32') await import('node:fs/promises').then(fs => fs.chmod(target, 0o755));
  console.log('yt-dlp instalado.');
}
await writeFile(path.join(toolsDir, '.ready'), new Date().toISOString());
