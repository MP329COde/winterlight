#!/usr/bin/env node
// Médias du site (site/media) tirés des boucles précalculées (baked/) : une affiche WebP et un
// extrait vidéo léger par scène, plus la vidéo d'en-tête. À relancer après un précalcul.
//   node tools/site-media.mjs [--only fireplace,tree]
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ffmpeg from 'ffmpeg-static';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'site', 'media', 'scenes');
mkdirSync(out, { recursive: true });
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
const index = JSON.parse(readFileSync(join(root, 'baked', 'index.json'), 'utf8'));
const run = args => {
  const result = spawnSync(ffmpeg, ['-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`ffmpeg ${args.join(' ')}`);
};
const clip = (input, output, width, crf) => run(['-i', input, '-an', '-vf', `scale=${width}:-2:flags=lanczos`,
  '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', String(crf), '-preset', 'slow', '-movflags', '+faststart', output]);
for (const entry of index.entries) {
  if (only && !only.includes(entry.id)) continue;
  const dir = join(root, 'baked', entry.dir);
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  run(['-i', join(dir, manifest.poster), '-vf', 'scale=1280:-2:flags=lanczos', '-c:v', 'libwebp', '-quality', '82', join(out, `${entry.id}.webp`)]);
  clip(join(dir, manifest.video), join(out, `${entry.id}.mp4`), 960, 29);
  console.log(entry.id, '→', entry.label);
}
if (!only || only.includes('fireplace')) {
  const dir = join(root, 'baked', 'fireplace');
  if (existsSync(join(dir, 'loop.mp4'))) clip(join(dir, 'loop.mp4'), join(root, 'site', 'media', 'hero.mp4'), 1920, 26);
  run(['-i', join(dir, 'poster.webp'), '-vf', 'scale=1920:-2:flags=lanczos', '-c:v', 'libwebp', '-quality', '80', join(root, 'site', 'media', 'hero.webp')]);
}
