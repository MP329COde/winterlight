#!/usr/bin/env node
// latest.json (mises à jour de l'application) reconstitué à partir des signatures d'un brouillon de Release.
// Secours du workflow « Publication » : au-delà d'une centaine de fichiers, tauri-action ne retrouve plus les
// signatures et n'écrit pas le fichier.
//   node tools/latest-json.mjs --version 1.0.1 --repo propriétaire/dépôt --sigs dossier-des-.sig --out latest.json
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

export function latestJson({ version, repo, notes = '', date = new Date().toISOString(), signature }) {
  const exe = `Winterlight_${version}_x64-setup.exe`, image = `Winterlight_${version}_amd64.AppImage`;
  const mac = 'Winterlight_universal.app.tar.gz';
  const files = {
    'linux-x86_64': image, 'linux-x86_64-appimage': image,
    'linux-x86_64-deb': `Winterlight_${version}_amd64.deb`, 'linux-x86_64-rpm': `Winterlight-${version}-1.x86_64.rpm`,
    'windows-x86_64': exe, 'windows-x86_64-nsis': exe,
    'darwin-aarch64': mac, 'darwin-x86_64': mac, 'darwin-aarch64-app': mac, 'darwin-x86_64-app': mac
  };
  const base = `https://github.com/${repo}/releases/download/v${version}/`;
  return { version, notes, pub_date: date, platforms: Object.fromEntries(Object.entries(files).map(([id, name]) =>
    [id, { signature: signature(`${name}.sig`), url: base + name }])) };
}

if (resolve(process.argv[1] ?? '') === resolve(import.meta.filename)) {
  const { values } = parseArgs({ options: { version: { type: 'string' }, repo: { type: 'string' }, sigs: { type: 'string' }, out: { type: 'string', default: 'latest.json' } } });
  const result = latestJson({ version: values.version, repo: values.repo,
    notes: 'Téléchargez l\'installateur de votre système ci-dessous.',
    signature: name => readFileSync(join(values.sigs, name), 'utf8').trim() });
  writeFileSync(values.out, `${JSON.stringify(result, null, 2)}\n`);
}
