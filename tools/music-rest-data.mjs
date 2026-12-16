#!/usr/bin/env node
// Manual only: npm run music:rest. Decodes each song's snippet with ffmpeg and
// writes src/data/music-rest.json, the resting waveform/spectrum/scope the
// classic /music page shows before play. Commit the JSON; builds never decode.
// Rerun after adding a song or replacing a snippet.
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(repoRoot, 'src', 'data', 'music-rest.json');
// The live meters run at the AudioContext's rate, usually 48kHz; decode at it
// so the spectrum bands land on the same frequencies.
const SAMPLE_RATE = 48000;

async function importTs(file, bundle) {
  const code = bundle
    ? (await build({ entryPoints: [file], bundle: true, write: false, format: 'esm', platform: 'node' })).outputFiles[0].text
    : (await transform(await readFile(file, 'utf8'), { loader: 'ts', format: 'esm' })).code;
  return import(`data:text/javascript,${encodeURIComponent(code)}`);
}

/** Decoded stereo PCM as two Float32Arrays. */
function decode(file) {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SAMPLE_RATE), '-'], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const chunks = [];
    ff.stdout.on('data', (chunk) => chunks.push(chunk));
    ff.on('error', (err) => reject(new Error(`ffmpeg is needed to regenerate the resting pictures: ${err.message}`)));
    ff.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg failed on ${file}`));
      const buf = Buffer.concat(chunks);
      const all = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
      const left = new Float32Array(all.length / 2);
      const right = new Float32Array(all.length / 2);
      for (let i = 0; i < left.length; i++) {
        left[i] = all[2 * i];
        right[i] = all[2 * i + 1];
      }
      resolve({ left, right });
    });
  });
}

// music.ts is import-free (see its header); rest-picture.ts imports analysis.ts.
const { SONGS } = await importTs(path.join(repoRoot, 'src', 'data', 'music.ts'), false);
const { analyseSnippet } = await importTs(path.join(repoRoot, 'src', 'lib', 'audio', 'rest-picture.ts'), true);

// One line per field keeps diffs of a regenerated file readable.
const entries = [];
for (const song of SONGS) {
  const { left, right } = await decode(path.join(repoRoot, 'public', song.audio));
  const picture = analyseSnippet(left, right);
  const fields = Object.entries(picture).map(([key, values]) => `    ${JSON.stringify(key)}: ${JSON.stringify(values)}`);
  entries.push(`  ${JSON.stringify(song.audio)}: {\n${fields.join(',\n')}\n  }`);
  console.log(`${song.audio}: ${(left.length / SAMPLE_RATE).toFixed(1)}s`);
}
const json = `{\n${entries.join(',\n')}\n}\n`;
await writeFile(outFile, json);
console.log(`wrote ${path.relative(repoRoot, outFile)} (${(Buffer.byteLength(json) / 1024).toFixed(1)} KB)`);
