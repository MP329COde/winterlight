#!/usr/bin/env node
// Ajoute des traductions au site : lit un fichier d'étape « N|en|es|de|it|pt|zh|ja » (N = numéro du texte dans
// `node tools/site-strings.mjs <site>`) et écrit tools/i18n-site/<nom>.psv avec le texte français en clé.
//   node tools/site-merge.mjs <site> <étape.txt> <nom>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { siteStrings } from './site-strings.mjs';
const [dir, stage, name] = process.argv.slice(2);
const root = resolve(import.meta.dirname, '..');
const keys = siteStrings(dir, JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version);
const lines = [];
for (const [n, raw] of readFileSync(stage, 'utf8').split('\n').entries()) {
  if (!raw.trim()) continue;
  const cells = raw.split('|');
  if (cells.length !== 8) throw new Error(`${stage}:${n + 1} : ${cells.length} colonnes`);
  const key = keys[Number(cells[0]) - 1];
  if (!key) throw new Error(`${stage}:${n + 1} : texte ${cells[0]} inconnu`);
  // Les variables {{version}} et {os} doivent être conservées.
  const vars = t => (t.match(/\{\{?\w+\}?\}/g) || []).sort().join();
  for (const t of cells.slice(1)) if (vars(t) !== vars(key)) throw new Error(`${stage}:${n + 1} : variables différentes (${key})`);
  lines.push([key, ...cells.slice(1)].join('|'));
}
mkdirSync(join(root, 'tools/i18n-site'), { recursive: true });
writeFileSync(join(root, 'tools/i18n-site', `${name}.psv`), lines.join('\n') + '\n');
console.log(`${lines.length} textes → tools/i18n-site/${name}.psv`);
