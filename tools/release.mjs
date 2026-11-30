#!/usr/bin/env node
// Publication d'une version de Winterlight.
//
//   npm run release -- 0.3.0            met 0.3.0 dans package.json, package-lock.json,
//                                       src-tauri/tauri.conf.json, Cargo.toml et Cargo.lock,
//                                       lance les tests, commite « Version 0.3.0 »,
//                                       étiquette v0.3.0 puis pousse branche et étiquette :
//                                       le workflow « Publication » construit et publie.
//   npm run release -- 0.3.0 --no-push  idem sans pousser (pour relire avant)
//   node tools/release.mjs --check [v0.3.0]
//                                       CI : versions identiques partout (et égales à l'étiquette)
//
// Avant : lancer le workflow « Précalcul » si le rendu a changé (la publication échoue
// sinon), et vérifier que les secrets de publication sont en place (voir README).
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const files = {
  package: join(root, 'package.json'),
  lock: join(root, 'package-lock.json'),
  tauri: join(root, 'src-tauri/tauri.conf.json'),
  cargo: join(root, 'src-tauri/Cargo.toml'),
  cargoLock: join(root, 'src-tauri/Cargo.lock')
};

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const cargoVersion = text => /^\[package\][^[]*?^version\s*=\s*"([^"]+)"/ms.exec(text)?.[1];
const cargoName = text => /^\[package\][^[]*?^name\s*=\s*"([^"]+)"/ms.exec(text)?.[1];

export function versions() {
  const cargo = readFileSync(files.cargo, 'utf8');
  const name = cargoName(cargo);
  const lockText = readFileSync(files.cargoLock, 'utf8');
  const lockEntry = new RegExp(`\\[\\[package\\]\\]\\nname = "${name}"\\nversion = "([^"]+)"`).exec(lockText);
  const lock = readJson(files.lock);
  return {
    'package.json': readJson(files.package).version,
    'package-lock.json': lock.version,
    'src-tauri/tauri.conf.json': readJson(files.tauri).version,
    'src-tauri/Cargo.toml': cargoVersion(cargo),
    'src-tauri/Cargo.lock': lockEntry?.[1]
  };
}

function setVersion(version) {
  for (const key of ['package', 'tauri']) {
    const data = readJson(files[key]);
    data.version = version;
    writeFileSync(files[key], JSON.stringify(data, null, 2) + '\n');
  }
  const lock = readJson(files.lock);
  lock.version = version;
  if (lock.packages?.['']) lock.packages[''].version = version;
  writeFileSync(files.lock, JSON.stringify(lock, null, 2) + '\n');
  const cargo = readFileSync(files.cargo, 'utf8');
  const name = cargoName(cargo);
  writeFileSync(files.cargo, cargo.replace(/^(\[package\][^[]*?^version\s*=\s*")[^"]+(")/ms, `$1${version}$2`));
  const lockText = readFileSync(files.cargoLock, 'utf8');
  writeFileSync(files.cargoLock, lockText.replace(
    new RegExp(`(\\[\\[package\\]\\]\\nname = "${name}"\\nversion = ")[^"]+(")`), `$1${version}$2`));
}

function run(command, args, { capture = false } = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: capture ? 'pipe' : 'inherit', encoding: 'utf8' });
  if (result.status !== 0) {
    console.error(`${command} ${args.join(' ')} a échoué.${capture ? `\n${result.stderr}` : ''}`);
    process.exit(result.status ?? 1);
  }
  return result.stdout?.trim();
}

function check(tag) {
  const found = versions();
  const distinct = new Set(Object.values(found));
  const problems = [];
  if (distinct.size !== 1) problems.push(`versions différentes : ${Object.entries(found).map(([file, v]) => `${file}=${v}`).join(', ')}`);
  const version = found['package.json'];
  if (!SEMVER.test(version ?? '')) problems.push(`version invalide : ${version}`);
  if (tag && tag !== `v${version}`) problems.push(`l'étiquette ${tag} ne correspond pas à la version ${version} (attendu v${version})`);
  if (problems.length) {
    console.error(`Publication impossible :\n- ${problems.join('\n- ')}\nCorrigez avec : npm run release -- <version>`);
    process.exit(1);
  }
  console.log(`Version ${version} cohérente${tag ? ` avec ${tag}` : ''}.`);
}

function release(version, { push }) {
  if (!SEMVER.test(version ?? '')) {
    console.error('Usage : npm run release -- <version> [--no-push]   (ex. 0.3.0)');
    process.exit(2);
  }
  const current = versions()['package.json'];
  if (version === current) console.log(`La version est déjà ${version} : seule l'étiquette sera créée.`);
  if (run('git', ['status', '--porcelain', '--untracked-files=no'], { capture: true })) {
    console.error('Des fichiers suivis sont modifiés : commitez-les ou mettez-les de côté avant de publier.');
    process.exit(1);
  }
  const tag = `v${version}`;
  if (run('git', ['tag', '--list', tag], { capture: true })) {
    console.error(`L'étiquette ${tag} existe déjà.`);
    process.exit(1);
  }
  run('npm', ['test']);
  if (version !== current) {
    setVersion(version);
    check();
    run('git', ['add', files.package, files.lock, files.tauri, files.cargo, files.cargoLock]);
    run('git', ['commit', '-m', `Version ${version}`]);
  }
  run('git', ['tag', '-a', tag, '-m', `Winterlight ${version}`]);
  if (!push) {
    console.log(`Version ${version} prête et étiquetée ${tag}. Pour publier : git push && git push origin ${tag}`);
    return;
  }
  const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { capture: true });
  run('git', ['push', 'origin', branch]);
  run('git', ['push', 'origin', tag]);
  console.log(`${tag} poussée : le workflow « Publication » construit et publie les installateurs.`);
}

if (resolve(process.argv[1] ?? '') === resolve(import.meta.filename)) {
  const args = process.argv.slice(2);
  if (args[0] === '--check') check(args[1] || '');
  else release(args.find(arg => !arg.startsWith('--')), { push: !args.includes('--no-push') });
}
