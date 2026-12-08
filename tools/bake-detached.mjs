#!/usr/bin/env node
// Lance le précalcul local en arrière-plan : le terminal peut être fermé, le travail continue.
//   npm run bake:detached                          précalcul de tout le catalogue puis publication des boucles
//   npm run bake:detached -- --release 0.4.6       idem, puis « npm run release -- 0.4.6 » si tout a réussi
//   npm run bake:detached -- --variants tree       options de bake.mjs transmises telles quelles
// Journal : bake-detached.log (à la racine) ; état : bake-detached.status (« en cours », « terminé » ou « échec »).
// Fonctionne sous Windows, macOS et Linux (processus détaché, sans dépendre du shell).
import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const log = join(root, 'bake-detached.log'), status = join(root, 'bake-detached.status');
const args = process.argv.slice(2);

if (args[0] === '--worker') {
  const rest = args.slice(1);
  const at = rest.indexOf('--release');
  const version = at >= 0 ? rest[at + 1] : null;
  const forwarded = at >= 0 ? rest.filter((_, i) => i !== at && i !== at + 1) : rest;
  const run = (script, extra) => spawn(process.execPath, [join(root, 'tools', script), ...extra], { cwd: root, stdio: 'inherit' });
  const wait = child => new Promise(done => child.on('close', code => done(code ?? 1)));
  const say = text => console.log(`\n[${new Date().toISOString()}] ${text}`);
  say('Précalcul local…');
  let code = await wait(run('bake-local.mjs', forwarded));
  if (code === 0 && version) { say(`Publication de la version ${version}…`); code = await wait(run('release.mjs', [version])); }
  say(code === 0 ? 'Terminé.' : `Échec (code ${code}).`);
  writeFileSync(status, code === 0 ? 'terminé\n' : 'échec\n');
  process.exit(code);
}

if (existsSync(status) && readFileSync(status, 'utf8').startsWith('en cours')) {
  console.error(`Un précalcul est déjà en cours (voir ${log}). Supprimez ${status} si ce n'est plus le cas.`);
  process.exit(1);
}
writeFileSync(status, 'en cours\n');
const out = openSync(log, 'w');
const child = spawn(process.execPath, [import.meta.filename, '--worker', ...args], { cwd: root, detached: true, stdio: ['ignore', out, out], windowsHide: true });
child.unref(); closeSync(out);
console.log(`Précalcul lancé en arrière-plan (processus ${child.pid}). Vous pouvez fermer ce terminal.`);
console.log(`Suivi : ${log}   |   état : ${status}`);
console.log('Tableau de bord (se ferme sans rien arrêter) : npm run bake:watch');
