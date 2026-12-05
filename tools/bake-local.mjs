#!/usr/bin/env node
// Précalcul local sur le GPU de la machine, puis publication automatique des boucles dans la Release
// « baked-loops » (celle que lit la publication d'une version).
//
//   npm run bake:local                      tout le catalogue (incrémental), puis publication
//   npm run bake:local -- --variants tree   quelques variantes (options de bake.mjs), puis publication
//   npm run bake:local -- --no-publish      précalcul seul
//
// Ce fichier n'entre pas dans l'empreinte du code de rendu (contrairement à tools/bake.mjs) :
// le modifier ne périme aucune boucle. Pas de publication si le précalcul échoue ou s'il s'agit
// d'un essai (durée, définition, préréglage ou réglages modifiés) : ces boucles ne sont pas celles du catalogue.
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const publish = !args.includes('--no-publish');
const forwarded = args.filter(arg => arg !== '--no-publish');
const draft = forwarded.some(arg => ['--seconds', '--size', '--preset', '--settings', '--out'].includes(arg.split('=')[0]));
const run = rest => spawnSync(process.execPath, [join(root, 'tools', ...rest[0].split('/')), ...rest.slice(1)], { stdio: 'inherit', cwd: root }).status;

if (run(['bake.mjs', '--gpu', ...forwarded])) process.exit(1);
if (!publish) process.exit(0);
if (draft) { console.log('Essai (options non standard) : boucles non publiées.'); process.exit(0); }
console.log('\nPublication des boucles dans la Release baked-loops…');
if (run(['bake-release.mjs', 'push'])) {
  console.error('La publication a échoué : relancez « npm run bake:push ».');
  process.exit(1);
}
