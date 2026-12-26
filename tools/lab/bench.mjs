#!/usr/bin/env node
// Mesure le moteur sur toutes les scènes (Chrome installé, GPU de la machine) et en garde une image.
//   node tools/lab/bench.mjs --out dossier [--profile balanced --profile high] [--scene id]
import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const { values } = parseArgs({ options: {
  out: { type: 'string', default: 'test-results/bench' },
  profile: { type: 'string', multiple: true },
  scene: { type: 'string', multiple: true }
} });
mkdirSync(values.out, { recursive: true });
const server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-lab', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
  args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
});
const results = [];
try {
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tools/lab/bench.html`);
    await page.waitForFunction(() => window.benchReady, null, { timeout: 180000 });
    return page;
  };
  let page = await open();
  const scenes = values.scene ?? await page.evaluate(() => window.bench.scenes());
  for (const profile of values.profile ?? ['balanced']) for (const scene of scenes) {
    try {
      const { image, ...result } = await page.evaluate(([scene, profile]) => window.bench.run(scene, profile), [scene, profile]);
      results.push(result);
      writeFileSync(path.join(values.out, `${scene}-${profile}.jpg`), Buffer.from(image.slice(image.indexOf(',') + 1), 'base64'));
      console.log(`${profile.padEnd(9)} ${scene.padEnd(34)} ${String(result.frameMs).padStart(7)} ms  p95 ${String(result.p95).padStart(7)}  ${String(result.calls).padStart(5)} appels  ${(result.triangles / 1e6).toFixed(2).padStart(6)} M tri  construite ${result.buildMs} ms${result.errors.length ? '  ⚠ ' + result.errors[0].slice(0, 120) : ''}`);
    } catch (error) {
      console.log(`${profile} ${scene} ÉCHEC ${error.message.split('\n')[0]}`);
      results.push({ scene, profile, failed: error.message });
      await page.close(); page = await open();
    }
    writeFileSync(path.join(values.out, 'bench.json'), JSON.stringify(results, null, 1));
  }
} finally {
  await browser.close();
  await server.close();
}
