#!/usr/bin/env node
// Contrôle d'un brouillon de Release avant le clic « Publish release » (workflow « Publication »).
//   node tools/check-draft.mjs --version 0.6.0 --repo propriétaire/dépôt --latest latest.json --files fichiers.txt
// Écrit latest.fixed.json : adresses définitives au lieu de celles du brouillon (« untagged-… » ou API).
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const REQUIRED = version => [
  `Winterlight_${version}_universal.dmg`, 'Winterlight_universal.app.tar.gz', 'Winterlight_universal.app.tar.gz.sig',
  `Winterlight_${version}_x64-setup.exe`, `Winterlight_${version}_x64-setup.exe.sig`,
  `Winterlight_${version}_amd64.AppImage`, `Winterlight_${version}_amd64.AppImage.sig`, `Winterlight_${version}_amd64.deb`, 'latest.json'
];
const PLATFORMS = ['darwin-aarch64', 'darwin-x86_64', 'windows-x86_64', 'linux-x86_64'];

/** Adresse publique définitive de chaque fichier ; `names` : fichiers présents dans le brouillon. */
export function checkDraft({ version, repo, latest, names }) {
  const problems = REQUIRED(version).filter(name => !names.includes(name)).map(name => `fichier absent : ${name}`);
  if (!names.some(name => name.endsWith('.tar'))) problems.push('aucun paquet de fonds (.tar)');
  if (latest.version !== version) problems.push(`latest.json annonce ${latest.version} au lieu de ${version}`);
  const base = `https://github.com/${repo}/releases/download/v${version}/`, platforms = {};
  for (const [id, entry] of Object.entries(latest.platforms ?? {})) {
    const name = decodeURIComponent(String(entry.url).split('/').pop());
    if (!entry.signature) problems.push(`${id} : signature absente`);
    if (!names.includes(name)) problems.push(`${id} : ${entry.url} ne désigne aucun fichier du brouillon`);
    platforms[id] = { ...entry, url: base + encodeURIComponent(name) };
  }
  for (const id of PLATFORMS) if (!platforms[id]) problems.push(`${id} : absent de latest.json`);
  return { problems, latest: { ...latest, platforms } };
}

if (resolve(process.argv[1] ?? '') === resolve(import.meta.filename)) {
  const arg = name => process.argv[process.argv.indexOf(`--${name}`) + 1];
  const text = readFileSync(arg('latest'), 'utf8'), latest = JSON.parse(text);
  const result = checkDraft({ version: arg('version'), repo: arg('repo'), latest, names: readFileSync(arg('files'), 'utf8').split('\n').filter(Boolean) });
  if (result.problems.length) { console.error(`Brouillon incomplet :\n- ${result.problems.join('\n- ')}`); process.exit(1); }
  const same = JSON.stringify(result.latest) === JSON.stringify(latest);
  writeFileSync('latest.fixed.json', same ? text : `${JSON.stringify(result.latest, null, 2)}\n`);
  console.log(`Brouillon ${arg('version')} complet : ${Object.keys(latest.platforms).length} plateformes${same ? '' : ', adresses corrigées'}.`);
}
