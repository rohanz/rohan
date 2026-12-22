#!/usr/bin/env node
// Manual only: npm run music:rest. Decodes each song's snippet with ffmpeg and
// writes src/data/music-rest.json, the resting waveform/spectrum/scope the
// classic /music page shows before play. Commit the JSON; builds never decode.
// Rerun after adding a song or replacing a snippet. It also writes
// src/data/gallery-music.json, the gallery music page's resting spectrum (in
// that page's own scale, src/lib/audio/gallery-spectrum.ts) and each snippet's
// waveform, so that page draws its resting picture without fetching audio.
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(repoRoot, 'src', 'data', 'music-rest.json');
const galleryFile = path.join(repoRoot, 'src', 'data', 'gallery-music.json');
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
const { ENVELOPE_RATE, envelope, restSpectrum } = await importTs(path.join(repoRoot, 'src', 'lib', 'audio', 'gallery-spectrum.ts'), true);
// Signed bytes as base64: a third of the size of the same numbers written out (the waveforms are 43k of them).
const base64 = (int8) => Buffer.from(int8.buffer, int8.byteOffset, int8.byteLength).toString('base64');

// One line per field keeps diffs of a regenerated file readable.
const entries = [];
const gallery = [];
for (const song of SONGS) {
  const { left, right } = await decode(path.join(repoRoot, 'public', song.audio));
  const picture = analyseSnippet(left, right);
  const fields = Object.entries(picture).map(([key, values]) => `    ${JSON.stringify(key)}: ${JSON.stringify(values)}`);
  entries.push(`  ${JSON.stringify(song.audio)}: {\n${fields.join(',\n')}\n  }`);
  const mono = left.map((l, i) => (l + right[i]) / 2);
  const { lo, hi } = envelope(mono, SAMPLE_RATE);
  gallery.push(`  ${JSON.stringify(song.audio)}: {\n    "freq": ${JSON.stringify(restSpectrum(mono, SAMPLE_RATE))},\n    "lo": "${base64(lo)}",\n    "hi": "${base64(hi)}"\n  }`);
  console.log(`${song.audio}: ${(left.length / SAMPLE_RATE).toFixed(1)}s`);
}
const json = `{\n${entries.join(',\n')}\n}\n`;
await writeFile(outFile, json);
console.log(`wrote ${path.relative(repoRoot, outFile)} (${(Buffer.byteLength(json) / 1024).toFixed(1)} KB)`);
const galleryJson = `{\n"rate": ${ENVELOPE_RATE},\n"songs": {\n${gallery.join(',\n')}\n}\n}\n`;
await writeFile(galleryFile, galleryJson);
console.log(`wrote ${path.relative(repoRoot, galleryFile)} (${(Buffer.byteLength(galleryJson) / 1024).toFixed(1)} KB)`);
