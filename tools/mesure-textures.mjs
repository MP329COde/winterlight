// Mesure des matières procédurales : temps de calcul et empreinte des pixels de chacune.
//   node tools/mesure-textures.mjs ecrire <fichier>    enregistre la référence
//   node tools/mesure-textures.mjs verifier <fichier>  liste les matières dont les pixels ont changé
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { generators } from '../src/textures.js';

const [mode = 'verifier', file] = process.argv.slice(2);
if (!file) throw new Error('Fichier de référence manquant.');
const result = {};
for (const [name, generate] of Object.entries(generators)) {
  const start = performance.now(), { albedo, normal, rough } = generate(256, {});
  const ms = Math.round(performance.now() - start);
  result[name] = { ms, empreinte: createHash('sha1').update(albedo).update(normal).update(rough).digest('hex') };
}
const total = Object.values(result).reduce((sum, entry) => sum + entry.ms, 0);
if (mode === 'ecrire') {
  writeFileSync(file, JSON.stringify(result, null, 1));
  console.log(`${Object.keys(result).length} matières, ${total} ms à 256 px`);
} else {
  const before = JSON.parse(readFileSync(file, 'utf8'));
  const names = new Set([...Object.keys(before), ...Object.keys(result)]);
  const changed = [...names].filter(name => before[name]?.empreinte !== result[name]?.empreinte);
  console.log(`${names.size} matières, ${total} ms ; changées : ${changed.join(', ') || 'aucune'}`);
}
