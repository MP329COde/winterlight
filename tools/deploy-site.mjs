#!/usr/bin/env node
// Construit le site (tools/build-site.mjs : pages, médias et démo de l'application) puis le publie sur GitHub Pages, dans le dépôt public des téléchargements : branche gh-pages de MP329COde/winterlight-releases, remplacée à chaque publication.
//   node tools/deploy-site.mjs [--repo propriétaire/dépôt]
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const repo = process.argv.includes('--repo') ? process.argv[process.argv.indexOf('--repo') + 1] : 'MP329COde/winterlight-releases';
const run = (cmd, args, cwd) => {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (result.status !== 0) { console.error(`${cmd} ${args.join(' ')} a échoué.`); process.exit(1); }
};
const work = mkdtempSync(join(tmpdir(), 'winterlight-site-'));
try {
  run('node', [join(root, 'tools', 'build-site.mjs'), work], root);
  writeFileSync(join(work, '.nojekyll'), '');
  run('git', ['init', '-q', '-b', 'gh-pages'], work);
  run('git', ['add', '-A'], work);
  run('git', ['-c', 'user.name=Winterlight', '-c', 'user.email=site@winterlight.invalid', 'commit', '-q', '-m', 'Site Winterlight'], work);
  run('git', ['push', '-q', '--force', process.env.RELEASES_TOKEN ? `https://x-access-token:${process.env.RELEASES_TOKEN}@github.com/${repo}.git` : `https://github.com/${repo}.git`, 'gh-pages'], work);
  // Active GitHub Pages sur gh-pages (sans effet s'il l'est déjà).
  spawnSync('gh', ['api', '-X', 'POST', `repos/${repo}/pages`, '-f', 'source[branch]=gh-pages', '-f', 'source[path]=/'], { stdio: 'ignore' });
  const [owner, name] = repo.split('/');
  console.log(`Site publié : https://${owner.toLowerCase()}.github.io/${name}/`);
} finally { rmSync(work, { recursive: true, force: true }); }
