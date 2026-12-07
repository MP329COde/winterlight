#!/usr/bin/env node
// Textes du site à traduire (clé = texte français tel qu'il apparaît dans les pages construites).
//   node tools/site-strings.mjs <dossier-du-site> [--missing]   liste les textes (ou ceux sans traduction)
// Les traductions sont dans tools/i18n-site/*.psv (colonnes : fr|en|es|de|it|pt|zh|ja) ;
// tools/build-site.mjs les assemble en <site>/i18n/<langue>.json.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const SITE_LANGS = ['en', 'es', 'de', 'it', 'pt', 'zh', 'ja'];
const normalize = text => text.replace(/\s+/g, ' ').trim();

export function siteStrings(dir, version = '') {
  const seen = new Map();
  const add = text => {
    const key = normalize(text).replaceAll(version && version !== '' ? version : '\0', '{{version}}');
    if (key.length > 1 && /[A-Za-zÀ-ÿ]/.test(key) && !seen.has(key)) seen.set(key, true);
  };
  for (const file of readdirSync(dir).filter(f => f.endsWith('.html')).sort()) {
    const html = readFileSync(join(dir, file), 'utf8').replace(/<(script|style|svg|pre|select)[\s\S]*?<\/\1>/g, '<x>').replace(/<!--[\s\S]*?-->/g, '');
    for (const m of html.matchAll(/>([^<>]+)</g)) add(decode(m[1]));
    for (const m of html.matchAll(/\b(?:alt|aria-label|title|placeholder)="([^"]+)"/g)) add(decode(m[1]));
    for (const m of html.matchAll(/<meta (?:name="description"|property="og:(?:title|description)") content="([^"]+)"/g)) add(decode(m[1]));
    for (const m of html.matchAll(/<title>([^<]+)<\/title>/g)) add(decode(m[1]));
    for (const m of html.matchAll(/data-(?:name|meta)="([^"]+)"/g)) add(decode(m[1]));
  }
  return [...seen.keys()];
}
const decode = text => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');

export function loadSiteDictionaries(root) {
  const folder = join(root, 'tools/i18n-site');
  const out = Object.fromEntries(SITE_LANGS.map(l => [l, {}]));
  if (!existsSync(folder)) return out;
  for (const file of readdirSync(folder).filter(f => f.endsWith('.psv')).sort()) {
    for (const [n, line] of readFileSync(join(folder, file), 'utf8').split('\n').entries()) {
      if (!line.trim()) continue;
      const cells = line.split('|');
      if (cells.length !== 8) throw new Error(`${file}:${n + 1} : ${cells.length} colonnes (attendu 8)`);
      SITE_LANGS.forEach((l, i) => { out[l][cells[0]] = cells[i + 1]; });
    }
  }
  return out;
}

if (resolve(process.argv[1] ?? '') === resolve(import.meta.filename)) {
  const dir = process.argv[2];
  const root = resolve(import.meta.dirname, '..');
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  const strings = siteStrings(dir, version);
  if (process.argv.includes('--missing')) {
    const dictionaries = loadSiteDictionaries(root);
    const missing = strings.filter(s => !dictionaries.en[s]);
    console.log(missing.join('\n')); console.error(`${missing.length} / ${strings.length} sans traduction`);
  } else console.log(strings.join('\n'));
}
