#!/usr/bin/env node
// Planches et audit du laboratoire des modèles, avec le Chrome installé et le GPU de la machine.
//   node tools/lab/run.mjs --url http://127.0.0.1:5174 --out /tmp/lab --category gifts --light jour
//   node tools/lab/run.mjs --url … --out … --audit
import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const { values } = parseArgs({ options: {
  url: { type: 'string' },
  out: { type: 'string', default: 'test-results/lab' },
  category: { type: 'string', multiple: true },
  ids: { type: 'string' },
  match: { type: 'string' },
  light: { type: 'string', multiple: true },
  angle: { type: 'string', default: '32' },
  columns: { type: 'string', default: '4' },
  rows: { type: 'string', default: '3' },
  step: { type: 'string', default: '1' },
  tile: { type: 'string', default: '400' },
  quality: { type: 'string', default: 'high' },
  audit: { type: 'boolean', default: false },
  unique: { type: 'boolean', default: false },
  help: { type: 'boolean', default: false }
} });
if (values.help) {
  console.log('--category id (répétable) --ids a,b --match texte --light jour|soir|nuit (répétable) --angle 32 --columns 4 --rows 3 --step 1 --quality high --audit --unique (une finition par modèle) --out dossier --url http://… (sinon serveur interne, sans rechargement)');
  process.exit(0);
}

mkdirSync(values.out, { recursive: true });
// Serveur sans rechargement à chaud : un fichier modifié pendant une longue passe ne coupe pas la page.
let server = null;
if (!values.url) {
  server = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-lab', logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  values.url = `http://127.0.0.1:${server.httpServer.address().port}`;
}
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
  args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
});
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  page.on('pageerror', error => console.error('Erreur de page :', error.message));
  await page.goto(`${values.url}/tools/lab/index.html?quality=${values.quality}`);
  await page.waitForFunction(() => window.labReady, null, { timeout: 180000 });

  const chosen = await page.evaluate(({ category, ids, match, step, unique, seen = new Set() }) => window.lab.models
    .filter(model => (!category || category.includes(model.category)) && (!ids || ids.includes(model.id)) && (!match || model.id.includes(match))
      && (!unique || !seen.has(`${model.category}/${model.type}/${model.params.item ?? model.label}`) && !!seen.add(`${model.category}/${model.type}/${model.params.item ?? model.label}`)))
    .filter((_, index) => index % step === 0)
    .map(model => ({ id: model.id, category: model.category })),
  { category: values.category, ids: values.ids?.split(','), match: values.match, step: Number(values.step), unique: values.unique });
  console.log(`${chosen.length} modèles`);

  if (values.audit) {
    const results = [];
    for (let i = 0; i < chosen.length; i += 40) {
      const batch = chosen.slice(i, i + 40).map(model => model.id);
      results.push(...await page.evaluate(wanted => window.lab.audit(window.lab.models.filter(model => wanted.includes(model.id))), batch));
      console.log(`${results.length}/${chosen.length}`);
    }
    writeFileSync(path.join(values.out, 'audit.json'), JSON.stringify(results, null, 1));
  } else {
    const size = Number(values.columns) * Number(values.rows);
    const groups = Map.groupBy(chosen, model => model.category);
    for (const [category, list] of groups) for (const light of values.light ?? ['jour']) {
      for (let page_ = 0; page_ * size < list.length; page_++) {
        const wanted = list.slice(page_ * size, (page_ + 1) * size).map(model => model.id);
        const { data, results } = await page.evaluate(async ({ wanted, options }) => {
          const results = await window.lab.sheet(wanted.map(id => window.lab.models.find(model => model.id === id)), options);
          return { results, data: document.querySelector('#sheet').toDataURL('image/jpeg', .92) };
        }, { wanted, options: { light, angle: Number(values.angle), columns: Number(values.columns), tile: Number(values.tile) } });
        const file = path.join(values.out, `${category}-${light}-${String(page_ + 1).padStart(2, '0')}.jpg`);
        writeFileSync(file, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
        const bad = results.filter(result => result.failed || result.errors.length);
        console.log(file, bad.length ? `⚠ ${bad.map(result => `${result.id}: ${result.errors[0]?.slice(0, 200)}`).join(' | ')}` : '');
      }
    }
  }
} finally {
  await browser.close();
  await server?.close();
}
