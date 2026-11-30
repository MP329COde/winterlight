#!/usr/bin/env node
// Build complet : précalcule (de façon incrémentale) toutes les boucles du catalogue
// dans baked/, puis construit le frontal. C'est la commande lancée par
// `tauri build` (beforeBuildCommand) : l'application installée embarque donc
// toutes ses boucles et ne précalcule jamais sur la machine de l'utilisateur.
//
//   WINTERLIGHT_SKIP_BAKE=1   ne précalcule rien (build de vérification rapide) ;
//                             l'index existant est conservé, ou créé vide.
//   WINTERLIGHT_BAKE_ARGS     options supplémentaires pour tools/bake.mjs
//                             (ex. « --preset standard --size 1920x1080 »).
// Hors CI, le précalcul utilise le GPU de la machine (--gpu). En CI, le build ne
// précalcule JAMAIS : les boucles viennent du workflow manuel « Précalcul » et le
// build échoue (bake.mjs --check) si l'une d'elles est absente ou périmée.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const node = process.execPath;
const run = (args, label) => {
  const result = spawnSync(args[0], args.slice(1), { cwd: root, stdio: 'inherit', env: process.env });
  if (result.status !== 0) { console.error(`${label} a échoué.`); process.exit(result.status ?? 1); }
};

const skip = /^(1|true|yes)$/i.test(process.env.WINTERLIGHT_SKIP_BAKE ?? '');
const extra = (process.env.WINTERLIGHT_BAKE_ARGS ?? '').split(/\s+/).filter(Boolean);
if (skip) {
  console.log('Précalcul ignoré (WINTERLIGHT_SKIP_BAKE) : seules les boucles déjà présentes seront livrées.');
  run([node, 'tools/bake.mjs', '--reindex'], 'L’indexation des boucles');
} else if (process.env.CI) {
  run([node, 'tools/bake.mjs', '--check', ...extra], 'La vérification des boucles précalculées');
  run([node, 'tools/bake.mjs', '--reindex'], 'L’indexation des boucles');
} else {
  const gpu = extra.includes('--gpu') ? [] : ['--gpu'];
  run([node, 'tools/bake.mjs', ...gpu, ...extra], 'Le précalcul');
}
run([node, 'node_modules/vite/bin/vite.js', 'build'], 'La construction du frontal');
