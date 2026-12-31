#!/usr/bin/env node
// Vignettes des fonds (src/editor/thumbs/<id>.jpg) tirées des affiches des boucles précalculées (baked/).
//   node tools/thumbs.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ffmpeg from 'ffmpeg-static';

const root = resolve(import.meta.dirname, '..');
const { entries } = JSON.parse(readFileSync(join(root, 'baked/index.json'), 'utf8'));
const done = new Set();
for (const entry of entries) {
  // Les « Décors d'hiver » ont une vignette par composition ; les autres fonds, leur première variante.
  const id = entry.scene === 'photo' ? `photo-${entry.settings?.photoIndex ?? 0}` : entry.scene;
  const poster = join(root, 'baked', entry.dir, 'poster.webp');
  if (done.has(id) || !existsSync(poster)) continue;
  const result = spawnSync(ffmpeg, ['-loglevel', 'error', '-y', '-i', poster, '-vf', 'scale=320:180:force_original_aspect_ratio=increase,crop=320:180', '-q:v', '5', join(root, 'src/editor/thumbs', `${id}.jpg`)], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
  done.add(id);
}
console.log(`${done.size} vignettes`);
