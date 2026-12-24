#!/usr/bin/env node
// Précalcul automatique : surveille le moteur (src/) et le contenu (content/) et recalcule sur le GPU
// les boucles périmées dès qu'une image change. Un précalcul devenu obsolète est arrêté puis relancé.
//
//   npm run bake:auto                        précalcule au fil des modifications (Ctrl+C pour arrêter)
//   npm run bake:auto -- --publish           publie aussi les boucles après chaque précalcul réussi
//   npm run bake:auto -- --variants tree     options de bake.mjs transmises telles quelles
//
// Seules les boucles dont l'empreinte a changé sont rendues : une retouche d'interface ne coûte rien.
import { execFileSync, spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const bake = join(root, 'tools/bake.mjs');
const publish = process.argv.includes('--publish');
const args = process.argv.slice(2).filter(arg => arg !== '--publish');
const QUIET_MS = 20_000; // on attend la fin des modifications avant de lancer le rendu
const say = text => console.log(`[${new Date().toLocaleTimeString('fr-FR')}] ${text}`);
const read = extra => execFileSync(process.execPath, [bake, ...extra], { cwd: root, encoding: 'utf8' }).trim();
const run = (script, extra) => spawn(process.execPath, [script, ...extra], { cwd: root, stdio: 'inherit' });

let job = null, seen = null, timer = null, busy = false;

async function update() {
  if (busy) return schedule();
  busy = true;
  try {
    // Empreintes du code et du contenu de chaque variante : inchangées, rien à refaire.
    const state = read(['--hash', '--variants', read(['--list']).split(/\s+/).join(',')]);
    if (state === seen) return;
    seen = state;
    if (job) {
      say('Le rendu a changé : précalcul en cours arrêté.');
      const stopped = new Promise(done => job.once('close', done));
      job.kill('SIGTERM');
      await stopped;
    }
    say('Précalcul des boucles périmées…');
    const child = job = run(bake, ['--gpu', ...args]);
    child.once('close', code => {
      if (job === child) job = null;
      if (code === 0) {
        say('Boucles à jour.');
        if (publish) run(join(root, 'tools/bake-release.mjs'), ['push']);
      } else if (code !== null && code !== 130) say(`Précalcul en échec (code ${code}) : nouvel essai à la prochaine modification.`);
    });
  } catch (error) {
    // Fichier en cours d'écriture ou scène invalide : la prochaine modification relancera.
    say(`État des boucles indisponible : ${error.message.split('\n')[0]}`);
  } finally { busy = false; }
}

function schedule(delay = QUIET_MS) {
  clearTimeout(timer);
  timer = setTimeout(update, delay);
}

for (const dir of ['src', 'content']) watch(join(root, dir), { recursive: true }, () => schedule());
say('Surveillance de src/ et content/ (Ctrl+C pour arrêter).');
schedule(0);
