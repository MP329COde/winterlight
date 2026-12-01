#!/usr/bin/env node
// Installation des dépendances en intégration continue : `npm ci` sans scripts, puis le binaire
// ffmpeg (précalcul, vérification des vidéos) avec plusieurs tentatives. Le script de
// ffmpeg-static échoue quand le téléchargement de son README ou de sa licence est refusé
// (statut 618 vu sur les machines GitHub) alors que le binaire est bien arrivé : seul le
// binaire compte ici.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }).status;
if (run('npm', ['ci', '--ignore-scripts']) !== 0) process.exit(1);
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static');
const ok = () => ffmpeg && existsSync(ffmpeg) && statSync(ffmpeg).size > 1e6;
for (let attempt = 1; attempt <= 4 && !ok(); attempt++) {
  run(process.execPath, [resolve(root, 'node_modules/ffmpeg-static/install.js')]);
  if (!ok() && attempt < 4) await new Promise(r => setTimeout(r, attempt * 5000));
}
if (!ok()) { console.error('ffmpeg introuvable après 4 tentatives.'); process.exit(1); }
console.log(`ffmpeg prêt : ${ffmpeg}`);
