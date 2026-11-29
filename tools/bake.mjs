#!/usr/bin/env node
// Précalcul photographique hors application (CI ou poste de travail).
// Chaque scène est rendue caméra fixe avec le même moteur que l'application,
// puis écrite dans public/baked/<clé>/ avec son manifeste. L'index
// public/baked/index.json permet à l'application de trouver ces boucles.
//
//   npm run bake                                 toutes les scènes, préréglage standard
//   npm run bake -- --scenes tree,forest --preset final --size 1920x1080
//   npm run bake -- --scenes tree --preset draft --seconds 1 --out /tmp/baked
//   npm run bake -- --reindex                    reconstruit l'index après fusion d'artefacts CI
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { BAKE_PRESETS, bakeKey, validManifest } from '../src/photo-bake.js';
import { SCENES, validateSettings } from '../src/settings.js';
import { referenceScenes } from '../src/reference-scenes.js';

const { values } = parseArgs({ options: {
  scenes: { type: 'string', default: SCENES.join(',') },
  preset: { type: 'string', default: 'standard' },
  size: { type: 'string', default: '1920x1080' },
  seconds: { type: 'string' },
  settings: { type: 'string' },
  out: { type: 'string', default: 'public/baked' },
  gpu: { type: 'boolean', default: false },
  reindex: { type: 'boolean', default: false }
} });
const out = resolve(values.out);
const indexPath = join(out, 'index.json');

// Les jobs CI précalculent chaque scène en parallèle : l'index est reconstruit à partir des manifestes.
if (values.reindex) {
  const entries = {};
  for (const dir of existsSync(out) ? await readdir(out, { withFileTypes: true }) : []) {
    if (!dir.isDirectory()) continue;
    const path = join(out, dir.name, 'manifest.json');
    if (!existsSync(path)) continue;
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    if (!validManifest(manifest)) throw new Error(`Manifeste invalide : ${path}`);
    (entries[manifest.key] ||= []).push({ dir: dir.name, width: manifest.width, height: manifest.height, frames: manifest.frames, fps: manifest.fps });
  }
  await mkdir(out, { recursive: true });
  await writeFile(indexPath, `${JSON.stringify({ format: 1, entries }, null, 1)}\n`);
  console.log(`${Object.keys(entries).length} précalcul(s) indexé(s) dans ${indexPath}`);
  process.exit(0);
}

const scenes = values.scenes.split(',').map(scene => scene.trim()).filter(Boolean);
for (const scene of scenes) if (!SCENES.includes(scene)) throw new Error(`Scène inconnue : ${scene}`);
if (!BAKE_PRESETS[values.preset]) throw new Error(`Préréglage inconnu : ${values.preset}`);
const [width, height] = values.size.split('x').map(Number);
if (!(width > 0 && height > 0)) throw new Error(`Définition invalide : ${values.size}`);
const seconds = values.seconds === undefined ? undefined : Number(values.seconds);
if (seconds !== undefined && !(seconds > 0)) throw new Error(`Durée invalide : ${values.seconds}`);
const overrides = values.settings ? JSON.parse(await readFile(values.settings, 'utf8')) : {};

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, clearScreen: false });
await server.listen();
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
// Sans GPU (CI), Chromium rend en logiciel avec SwiftShader : plus lent mais identique.
const browser = await chromium.launch({ args: values.gpu ? ['--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

const index = existsSync(indexPath) ? JSON.parse(await readFile(indexPath, 'utf8')) : { format: 1, entries: {} };
try {
  for (const scene of scenes) {
    // Mêmes réglages que l'application à la sélection de la scène (ambiance d'une composition de référence).
    const mood = scene === 'photo' ? { skyMood: referenceScenes[overrides.photoIndex ?? 0].mood } : {};
    const settings = validateSettings({ ...mood, ...overrides, scene, renderMode: 'photographic', bakeQuality: values.preset });
    const key = bakeKey(settings, values.preset);
    const started = Date.now();
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    page.on('pageerror', error => console.error(`[${scene}]`, error.message));
    await page.route(`${origin}/__bake`, route => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><html><body style="margin:0"><canvas style="width:100vw;height:100vh;display:block"></canvas></body></html>' }));
    await page.goto(`${origin}/__bake`);
    const dir = join(out, `${key}-${width}x${height}`);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    await page.exposeFunction('__writeBakeFrame', async (name, base64) => writeFile(join(dir, name), Buffer.from(base64, 'base64')));
    await page.exposeFunction('__bakeProgress', progress => process.stdout.write(`\r${scene} : ${Math.round(progress * 100)} %   `));
    const manifest = await page.evaluate(async ({ settings, preset, key, width, height, seconds }) => {
      const { Engine } = await import('/src/engine.js');
      const { bakeLoop } = await import('/src/photo-baker.js');
      const { BAKE_PRESETS, photographicSettings, visualSettings } = await import('/src/photo-bake.js');
      if (seconds) BAKE_PRESETS[preset] = { ...BAKE_PRESETS[preset], seconds, overlap: Math.min(BAKE_PRESETS[preset].overlap, Math.round(BAKE_PRESETS[preset].fps * seconds / 2)) };
      const errors = [];
      // Le moteur rend la scène telle quelle (mode temps réel) : c'est cet outil qui précalcule.
      const engine = new Engine(document.querySelector('canvas'), photographicSettings({ ...settings, renderMode: 'realtime' }), message => errors.push(message));
      engine.setRunning(false);
      const toBase64 = blob => new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(blob);
      });
      let manifest;
      try {
        ({ manifest } = await bakeLoop(engine, preset, {
          key, width, height, settings: visualSettings(settings),
          onProgress: window.__bakeProgress,
          onFrame: async (index, blob) => {
            const extension = blob.type === 'image/webp' ? 'webp' : 'jpg';
            await window.__writeBakeFrame(`frame-${String(index).padStart(4, '0')}.${extension}`, await toBase64(blob));
          }
        }));
      } finally { engine.dispose(); }
      if (errors.length) throw new Error(errors.join('\n'));
      return manifest;
    }, { settings, preset: values.preset, key, width, height, seconds });
    if (!validManifest(manifest)) throw new Error(`Manifeste invalide pour ${scene}`);
    await writeFile(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
    const entry = { dir: `${key}-${width}x${height}`, width: manifest.width, height: manifest.height, frames: manifest.frames, fps: manifest.fps };
    index.entries[key] = [...(index.entries[key] || []).filter(item => item.dir !== entry.dir), entry];
    await page.close();
    console.log(`\r${scene} : ${manifest.frames} images ${manifest.width}×${manifest.height} en ${Math.round((Date.now() - started) / 1000)} s → ${entry.dir}`);
  }
  await writeFile(indexPath, `${JSON.stringify(index, null, 1)}\n`);
} finally {
  await browser.close();
  await server.close();
}
