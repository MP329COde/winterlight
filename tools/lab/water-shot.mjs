#!/usr/bin/env node
// Captures du banc de l'eau. node tools/lab/water-shot.mjs vues.json dossier
// vues.json : [{ "name", "scene" ou "doc", "time", "camera", "target", "fov" }]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const [list, out = 'test-results/water'] = process.argv.slice(2);
const views = JSON.parse(readFileSync(list, 'utf8'));
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-water', logLevel: 'error', optimizeDeps: { entries: ['tools/lab/water.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
await server.listen();
const url = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
  args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
});
try {
  let page = null, loaded = '';
  for (const view of views) {
    const key = JSON.stringify(view.doc ?? view.scene);
    if (key !== loaded) {
      await page?.close();
      page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      page.on('pageerror', error => console.error('Erreur de page :', error.message));
      await page.goto(`${url}/tools/lab/water.html${view.scene ? `?scene=${view.scene}` : ''}`);
      await page.waitForFunction(() => window.waterReady, null, { timeout: 60000 });
      await page.evaluate(doc => window.water.load(doc), view.doc ?? null);
      await page.waitForTimeout(4000);
      loaded = key;
    }
    const data = await page.evaluate(options => window.water.shot(options), view);
    writeFileSync(path.join(out, `${view.name}.jpg`), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
    if (view.measure) console.log(JSON.stringify(await page.evaluate(() => window.water.measure())));
    const errors = await page.evaluate(() => window.water.errors.splice(0));
    console.log(view.name, errors.slice(0, 3).join(' | '));
  }
} finally {
  await browser.close();
  await server.close();
}
