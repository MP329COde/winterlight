import test from 'node:test';
import assert from 'node:assert/strict';
import { REQUIRED, checkDraft } from '../tools/check-draft.mjs';

const version = '0.6.0', repo = 'auteur/depot', names = [...REQUIRED(version), 'fonds-1.tar'];
const file = { 'darwin-aarch64': 'Winterlight_universal.app.tar.gz', 'darwin-x86_64': 'Winterlight_universal.app.tar.gz',
  'windows-x86_64': `Winterlight_${version}_x64-setup.exe`, 'linux-x86_64': `Winterlight_${version}_amd64.AppImage` };
const latest = base => ({ version, platforms: Object.fromEntries(Object.entries(file).map(([id, name]) => [id, { signature: 's', url: base + name }])) });

test('les adresses du brouillon deviennent les adresses définitives', () => {
  const { problems, latest: fixed } = checkDraft({ version, repo, names, latest: latest('https://github.com/auteur/depot/releases/download/untagged-abc/') });
  assert.deepEqual(problems, []);
  for (const [id, name] of Object.entries(file)) assert.equal(fixed.platforms[id].url, `https://github.com/${repo}/releases/download/v${version}/${name}`);
});

test('fichier, plateforme, signature ou version manquants : le brouillon est refusé', () => {
  const data = latest('https://exemple/'); delete data.platforms['linux-x86_64']; data.platforms['windows-x86_64'].signature = ''; data.version = '0.5.0';
  const { problems } = checkDraft({ version, repo, latest: data, names: names.filter(name => !/\.dmg$|\.tar$/.test(name)) });
  for (const pattern of [/\.dmg/, /paquet de fonds/, /linux-x86_64 : absent/, /windows-x86_64 : signature/, /0\.5\.0/]) assert.ok(problems.some(text => pattern.test(text)), String(pattern));
});
