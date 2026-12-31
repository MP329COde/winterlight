#!/usr/bin/env node
// Captures de tree.html avec le Chrome installé, sans rechargement à chaud.
//   node tools/lab/tree-shot.mjs sortie.png "models=nordmann&zoom=2" [sortie2.png "…"]
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-lab', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
await server.listen();
const url = `http://127.0.0.1:${server.httpServer.address().port}/tools/lab/tree.html`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
try {
  for (let i = 0; i < args.length; i += 2) {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    page.on('pageerror', error => console.error('Erreur de page :', error.message));
    page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
    await page.goto(`${url}?${args[i + 1]}`);
    await page.waitForFunction(() => window.sheetReady, null, { timeout: 180000 });
    await page.screenshot({ path: args[i], fullPage: true });
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
