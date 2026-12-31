#!/usr/bin/env node
// Relevé des textures procédurales demandées par chaque fond → src/scene-textures.json.
// Le moteur les fait générer dans ses workers avant de construire la scène, au lieu de figer l'interface.
//   node tools/scene-textures.mjs [port d'un serveur vite déjà lancé]
import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const port = process.argv[2] ?? '5173';
const browser = await chromium.launch({ ...(process.env.PLAYWRIGHT_CHROME && { executablePath: process.env.PLAYWRIGHT_CHROME }),
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const list = [], index = new Map(), scenes = {};
let page;
const open = async () => {
  page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  await page.goto(`http://127.0.0.1:${port}/tools/lab/perf.html`);
  await page.waitForFunction(() => window.perfReady, null, { timeout: 120000 });
};
await open();
for (const id of await page.evaluate(() => window.perf.scenes())) {
  let requests;
  for (let attempt = 1; !requests; attempt++) {
    try {
      requests = await page.evaluate(async id => {
        await window.perf.run(id, { profile: 'balanced', frames: 1, override: { scale: .5 } });
        return window.perf.engine.textures.requests;
      }, id);
    } catch (error) {
      // Le serveur de développement peut recharger la page (dépendances réoptimisées).
      if (attempt === 3) throw error;
      await page.close(); await open();
    }
  }
  scenes[id] = requests.map(request => {
    const key = JSON.stringify(request);
    if (!index.has(key)) { index.set(key, list.length); list.push(request); }
    return index.get(key);
  });
  console.log(id, requests.length);
  // Une page neuve régulièrement : la mémoire graphique d'une soixantaine de scènes s'accumulait.
  if (Object.keys(scenes).length % 12 === 0) { await page.close(); await open(); }
}
await browser.close();
await writeFile(new URL('../src/scene-textures.json', import.meta.url), JSON.stringify({ textureQuality: 'medium', size: 512, requests: list, scenes }) + '\n');
console.log(`${Object.keys(scenes).length} fonds, ${list.length} jeux distincts`);
