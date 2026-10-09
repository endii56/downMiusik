import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { windowsHide: true, shell: false });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(stderr)));
  });
}

test('FFmpeg genera un MP3 real con etiquetas ID3', { timeout: 20_000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'downmiusik-test-'));
  const output = path.join(directory, 'prueba.mp3');
  try {
    await run(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '0.15', '-c:a', 'libmp3lame', '-q:a', '9', '-metadata', 'title=Prueba downMiusik', '-id3v2_version', '3', output]);
    assert.ok((await stat(output)).size > 100);
    const bytes = await readFile(output);
    assert.equal(bytes.subarray(0, 3).toString('ascii'), 'ID3');
    assert.ok(bytes.includes(Buffer.from('Prueba downMiusik')));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
