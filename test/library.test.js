import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acceptProposal, bakeHash, checkAuth, createLibraryMiddleware, install, list, packItem, parseProposal, parseReleaseMeta, proposals, propose, publish, rejectProposal, resolveRepo } from '../tools/library.mjs';
import { RULES_VERSION, checkProposal, gltfProblems, textProblems } from '../tools/library-rules.mjs';

// Faux `gh` : enregistre ses appels et simule les releases dans un dossier d'état.
const FAKE_GH = String.raw`
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
const [state, ...args] = process.argv.slice(2);
appendFileSync(join(state, 'calls.log'), JSON.stringify(args) + '\n');
const config = JSON.parse(readFileSync(join(state, 'config.json'), 'utf8'));
const opt = name => args[args.indexOf(name) + 1];
const releases = join(state, 'releases');
mkdirSync(releases, { recursive: true });
// Publications rangées par dépôt : <propriétaire>~<dépôt>~<étiquette>.
const key = tag => (opt('--repo') || '').replace('/', '~') + '~' + tag;
const issuesFile = join(state, 'issues.json');
const issues = existsSync(issuesFile) ? JSON.parse(readFileSync(issuesFile, 'utf8')) : [];
const saveIssues = () => writeFileSync(issuesFile, JSON.stringify(issues));
const [a, b] = args;
if (a === 'auth' && b === 'status') {
  if (!config.user) { console.error('You are not logged into any GitHub hosts. To log in, run: gh auth login'); process.exit(1); }
  console.error('github.com\n  ✓ Logged in to github.com account ' + config.user); process.exit(0);
}
if (a === 'api' && b === 'user') { if (!config.user) process.exit(1); console.log(config.user); process.exit(0); }
if (a === 'repo' && b === 'view') { if (!config.repos.includes(args[2])) { console.error('GraphQL: Could not resolve to a Repository'); process.exit(1); } console.log('{"name":"x"}'); process.exit(0); }
if (a === 'release' && b === 'create') {
  const tag = args[2], file = args[3], dir = join(releases, key(tag));
  if (existsSync(dir)) { console.error('tag already exists'); process.exit(1); }
  mkdirSync(dir); copyFileSync(file, join(dir, basename(file)));
  writeFileSync(join(dir, 'release.json'), JSON.stringify({ tagName: tag, name: opt('--title'), body: opt('--notes'), repo: opt('--repo') }));
  console.log('https://github.com/' + opt('--repo') + '/releases/tag/' + tag); process.exit(0);
}
if (a === 'release' && b === 'list') {
  const prefix = key('');
  console.log(JSON.stringify(readdirSync(releases).filter(name => name.startsWith(prefix)).map(name => name.slice(prefix.length))
    .map(tag => ({ tagName: tag, name: tag, publishedAt: '2026-11-30T10:00:00Z', isDraft: false })))); process.exit(0);
}
if (a === 'release' && b === 'view') {
  const dir = join(releases, key(args[2]));
  const meta = JSON.parse(readFileSync(join(dir, 'release.json'), 'utf8'));
  const assets = readdirSync(dir).filter(name => name !== 'release.json').map(name => ({ name, size: statSync(join(dir, name)).size }));
  console.log(JSON.stringify({ ...meta, url: 'https://example.test/' + args[2], author: { login: config.user }, publishedAt: '2026-11-30T10:00:00Z', assets })); process.exit(0);
}
if (a === 'release' && b === 'download') {
  const dir = join(releases, key(args[2]));
  if (!existsSync(dir)) { console.error('release not found'); process.exit(1); }
  for (const name of readdirSync(dir).filter(name => name.endsWith('.tar.gz'))) copyFileSync(join(dir, name), join(opt('--dir'), name));
  process.exit(0);
}
if (a === 'issue' && b === 'create') {
  issues.push({ number: issues.length + 1, repo: opt('--repo'), title: opt('--title'), body: opt('--body'), state: 'OPEN', author: { login: config.user }, url: 'https://example.test/issues/' + (issues.length + 1), createdAt: '2026-12-01T10:00:00Z' });
  saveIssues(); console.log('https://example.test/issues/' + issues.length); process.exit(0);
}
if (a === 'issue' && b === 'list') { console.log(JSON.stringify(issues.filter(issue => issue.repo === opt('--repo') && issue.state === 'OPEN'))); process.exit(0); }
if (a === 'issue' && b === 'view') { const issue = issues.find(item => item.number === Number(args[2]) && item.repo === opt('--repo')); if (!issue) process.exit(1); console.log(JSON.stringify(issue)); process.exit(0); }
if (a === 'issue' && b === 'close') { const issue = issues.find(item => item.number === Number(args[2])); issue.state = 'CLOSED'; issue.comment = opt('--comment'); saveIssues(); process.exit(0); }
console.error('commande inattendue : ' + args.join(' ')); process.exit(2);
`;

const HASH = 'abcdef0123456789';
const GLB = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(16, 1)]);

async function setup({ user = 'tester', repos = ['tester/winterlight-library'] } = {}) {
  const base = await mkdtemp(join(tmpdir(), 'winterlight-library-'));
  const state = join(base, 'gh-state');
  await mkdir(state);
  await writeFile(join(base, 'gh.mjs'), FAKE_GH);
  await writeFile(join(state, 'config.json'), JSON.stringify({ user, repos }));
  const gh = [process.execPath, join(base, 'gh.mjs'), state];
  const site = async name => {
    const root = join(base, name);
    await mkdir(join(root, 'content', 'scenes'), { recursive: true });
    await mkdir(join(root, 'baked'), { recursive: true });
    return { root, contentDir: join(root, 'content'), bakedDir: join(root, 'baked') };
  };
  const calls = async () => (await readFile(join(state, 'calls.log'), 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  return { base, gh, state, site, calls, cleanup: () => rm(base, { recursive: true, force: true }) };
}

const sceneData = {
  format: 1, id: 'veillee', base: 'empty', label: { fr: 'Veillée' }, elements: [
    { id: 'sapin', type: 'tree', position: [0, 0, 0], params: { model: 'mon-sapin' } },
    { id: 'renne', type: 'model', model: 'content/models/renne.glb', position: [1, 0, 0] }
  ]
};

async function author(dirs, { codeHash = HASH, loop = true } = {}) {
  const { contentDir, bakedDir } = dirs;
  await writeFile(join(contentDir, 'scenes', 'veillee.json'), JSON.stringify(sceneData));
  await mkdir(join(contentDir, 'models'), { recursive: true });
  await writeFile(join(contentDir, 'models', 'renne.glb'), GLB);
  await writeFile(join(contentDir, 'models', 'etoile.glb'), GLB);
  await writeFile(join(contentDir, 'models', 'inutile.glb'), GLB);
  await mkdir(join(contentDir, 'trees'), { recursive: true });
  await writeFile(join(contentDir, 'trees', 'mon-sapin.json'), JSON.stringify({ id: 'mon-sapin', topper: 'content/models/etoile.glb' }));
  await writeFile(join(contentDir, 'bake-catalog.json'), JSON.stringify({ format: 1, preset: 'final', size: '2560x1440',
    variants: [{ id: 'fireplace', scene: 'fireplace', settings: {} }, { id: 'veillee', scene: 'veillee', label: 'Veillée', settings: { skyMood: 'blueHour' } }] }));
  if (!loop) return;
  const loopDir = join(bakedDir, 'veillee');
  await mkdir(loopDir, { recursive: true });
  await writeFile(join(loopDir, 'loop.mp4'), 'video');
  await writeFile(join(loopDir, 'poster.webp'), 'poster');
  await writeFile(join(loopDir, 'manifest.json'), JSON.stringify({ format: 2, key: 'k1', variant: 'veillee', scene: 'veillee', preset: 'final',
    width: 64, height: 36, fps: 30, frames: 30, duration: 1, video: 'loop.mp4', poster: 'poster.webp', codeHash, settings: {} }));
}

const currentHash = async () => HASH;

test('packItem rassemble scène, modèles, sapin personnalisé et boucle avec un inventaire sha256', async () => {
  const env = await setup();
  try {
    const dirs = await env.site('auteur');
    await author(dirs);
    const item = await packItem(dirs.root, { ...dirs, scene: 'veillee', author: 'Alice', currentHash });
    assert.deepEqual(item.meta.files.map(file => file.path), [
      'baked/veillee/loop.mp4', 'baked/veillee/manifest.json', 'baked/veillee/poster.webp',
      'content/models/etoile.glb', 'content/models/renne.glb', 'content/scenes/veillee.json', 'content/trees/mon-sapin.json'
    ]);
    assert.equal(item.meta.codeHash, HASH);
    assert.equal(item.meta.name, 'Veillée');
    assert.equal(item.meta.author, 'Alice');
    assert.ok(item.meta.files.every(file => /^[0-9a-f]{64}$/.test(file.sha256)));
    assert.ok(item.archive.endsWith('veillee.winterlight.tar.gz') && existsSync(item.archive));
    await rm(join(item.archive, '..'), { recursive: true, force: true });
  } finally { await env.cleanup(); }
});

test('packItem refuse une boucle absente ou périmée', async () => {
  const env = await setup();
  try {
    const absent = await env.site('sans-boucle');
    await author(absent, { loop: false });
    await assert.rejects(packItem(absent.root, { ...absent, scene: 'veillee', currentHash }), error => error.code === 'NOT_BAKED' && /Précalculez d'abord sur votre ordinateur/.test(error.message));
    const stale = await env.site('perimee');
    await author(stale, { codeHash: '0000000000000000' });
    await assert.rejects(packItem(stale.root, { ...stale, scene: 'veillee', currentHash }), error => error.code === 'STALE_BAKE' && /Précalculez d'abord sur votre ordinateur/.test(error.message));
  } finally { await env.cleanup(); }
});

test('publication, liste puis installation vérifiée sur un autre poste', async () => {
  const env = await setup();
  try {
    const source = await env.site('auteur');
    await author(source);
    const item = await packItem(source.root, { ...source, scene: 'veillee', author: 'Alice', currentHash, date: new Date('2026-11-30T09:05:00Z') });
    const published = await publish({ root: source.root, gh: env.gh, item, notes: 'Une veillée au coin du feu.' });
    assert.equal(published.repo, 'tester/winterlight-library');
    assert.equal(published.tag, 'veillee-20261130-0905');
    const create = (await env.calls()).find(args => args[0] === 'release' && args[1] === 'create');
    assert.deepEqual(create.slice(0, 6), ['release', 'create', 'veillee-20261130-0905', item.archive, '--repo', 'tester/winterlight-library']);

    const { items } = await list({ root: source.root, gh: env.gh });
    assert.equal(items.length, 1);
    assert.equal(items[0].name, 'Veillée');
    assert.equal(items[0].author, 'Alice');
    assert.equal(items[0].files, 7);

    const target = await env.site('lecteur');
    const result = await install({ ...target, gh: env.gh, tag: published.tag, reindex: false });
    assert.equal(result.id, 'veillee');
    assert.equal(JSON.parse(await readFile(join(target.contentDir, 'scenes', 'veillee.json'), 'utf8')).id, 'veillee');
    assert.deepEqual(await readFile(join(target.contentDir, 'models', 'renne.glb')), GLB);
    assert.ok(existsSync(join(target.contentDir, 'trees', 'mon-sapin.json')));
    assert.equal(await readFile(join(target.bakedDir, 'veillee', 'loop.mp4'), 'utf8'), 'video');
    const catalog = JSON.parse(await readFile(join(target.contentDir, 'bake-catalog.json'), 'utf8'));
    assert.deepEqual(catalog.variants.find(variant => variant.id === 'veillee').settings, { skyMood: 'blueHour' });

    // Une scène locale du même id n'est pas écrasée sans overwrite.
    await assert.rejects(install({ ...target, gh: env.gh, tag: published.tag, reindex: false }), error => error.code === 'CONFLICT' && error.status === 409);
    const again = await install({ ...target, gh: env.gh, tag: published.tag, overwrite: true, reindex: false });
    assert.ok(again.replaced.includes('content/scenes/veillee.json'));
    await rm(join(item.archive, '..'), { recursive: true, force: true });
  } finally { await env.cleanup(); }
});

test('packItem embarque les composants personnalisés des réglages *Model de la variante et install les restaure', async () => {
  const env = await setup();
  try {
    const source = await env.site('auteur');
    await author(source);
    await writeFile(join(source.contentDir, 'bake-catalog.json'), JSON.stringify({ format: 1, preset: 'final', size: '2560x1440',
      variants: [{ id: 'veillee', scene: 'veillee', label: 'Veillée', settings: { skyMood: 'blueHour', hearthModel: 'ma-cheminee', candleModel: 'tapers', garlandModel: 'absente' } }] }));
    await mkdir(join(source.contentDir, 'components', 'hearthModel'), { recursive: true });
    const component = JSON.stringify({ id: 'ma-cheminee', base: 'granite', name: { fr: 'Ma cheminée' } });
    await writeFile(join(source.contentDir, 'components', 'hearthModel', 'ma-cheminee.json'), component);
    const item = await packItem(source.root, { ...source, scene: 'veillee', currentHash, date: new Date('2026-11-30T09:06:00Z') });
    const paths = item.meta.files.map(file => file.path);
    assert.ok(paths.includes('content/components/hearthModel/ma-cheminee.json'));
    assert.ok(!paths.some(path => path.includes('tapers') || path.includes('absente')), 'choix intégrés ou introuvables : aucun fichier');

    const published = await publish({ root: source.root, gh: env.gh, item });
    const target = await env.site('lecteur');
    await install({ ...target, gh: env.gh, tag: published.tag, reindex: false });
    assert.equal(await readFile(join(target.contentDir, 'components', 'hearthModel', 'ma-cheminee.json'), 'utf8'), component);
    await rm(join(item.archive, '..'), { recursive: true, force: true });
  } finally { await env.cleanup(); }
});

test('install refuse une archive dont une empreinte sha256 ne correspond pas', async () => {
  const env = await setup();
  try {
    const source = await env.site('auteur');
    await author(source);
    const item = await packItem(source.root, { ...source, scene: 'veillee', currentHash });
    const published = await publish({ root: source.root, gh: env.gh, item });
    // Archive altérée : on refait l'archive avec une vidéo modifiée mais l'ancien inventaire.
    const tampered = join(env.base, 'tampered');
    await mkdir(tampered);
    const { execFileSync } = await import('node:child_process');
    execFileSync('tar', ['-xzf', item.archive, '-C', tampered]);
    await writeFile(join(tampered, 'baked', 'veillee', 'loop.mp4'), 'autre');
    const releaseDir = join(env.state, 'releases', `${published.repo.replace('/', '~')}~${published.tag}`);
    const [archiveName] = (await readdir(releaseDir)).filter(name => name.endsWith('.tar.gz'));
    execFileSync('tar', ['-czf', join(releaseDir, archiveName), '-C', tampered, 'winterlight-item.json', 'content', 'baked'], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
    const target = await env.site('lecteur');
    await assert.rejects(install({ ...target, gh: env.gh, tag: published.tag, reindex: false }), error => error.code === 'BAD_SHA256');
    assert.equal(existsSync(join(target.contentDir, 'scenes', 'veillee.json')), false);
    await rm(join(item.archive, '..'), { recursive: true, force: true });
  } finally { await env.cleanup(); }
});

test('dépôt absent : erreur explicite avec la commande de création, sans création automatique', async () => {
  const env = await setup({ repos: [] });
  try {
    const dirs = await env.site('auteur');
    await author(dirs);
    const item = await packItem(dirs.root, { ...dirs, scene: 'veillee', currentHash });
    await assert.rejects(publish({ root: dirs.root, gh: env.gh, item }), error =>
      error.code === 'REPO_MISSING' && error.command === 'gh repo create tester/winterlight-library --public --description "Bibliothèque de créations Winterlight"');
    assert.equal((await env.calls()).some(args => args[0] === 'repo' && args[1] === 'create'), false);
    assert.equal((await env.calls()).some(args => args[1] === 'create'), false);
    await rm(join(item.archive, '..'), { recursive: true, force: true });
  } finally { await env.cleanup(); }
});

test('choix du dépôt : variable d’environnement, fichier .winterlight/library.json, puis défaut', async () => {
  const env = await setup();
  const saved = process.env.WINTERLIGHT_LIBRARY_REPO;
  try {
    const dirs = await env.site('auteur');
    delete process.env.WINTERLIGHT_LIBRARY_REPO;
    assert.equal(await resolveRepo({ root: dirs.root, gh: env.gh }), 'tester/winterlight-library');
    await mkdir(join(dirs.root, '.winterlight'));
    await writeFile(join(dirs.root, '.winterlight', 'library.json'), JSON.stringify({ repo: 'famille/creations' }));
    assert.equal(await resolveRepo({ root: dirs.root, gh: env.gh }), 'famille/creations');
    process.env.WINTERLIGHT_LIBRARY_REPO = 'club/hiver';
    assert.equal(await resolveRepo({ root: dirs.root, gh: env.gh }), 'club/hiver');
    await assert.rejects(resolveRepo({ repo: 'pas un dépôt', gh: env.gh }), error => error.status === 400);
  } finally {
    if (saved === undefined) delete process.env.WINTERLIGHT_LIBRARY_REPO; else process.env.WINTERLIGHT_LIBRARY_REPO = saved;
    await env.cleanup();
  }
});

test('checkAuth : connecté, déconnecté, gh absent', async () => {
  const env = await setup();
  const out = await setup({ user: null });
  try {
    assert.deepEqual(await checkAuth({ gh: env.gh }), { installed: true, authenticated: true, user: 'tester', message: 'Connecté à GitHub en tant que tester.' });
    const anonymous = await checkAuth({ gh: out.gh });
    assert.equal(anonymous.authenticated, false);
    assert.match(anonymous.message, /gh auth login/);
    const missing = await checkAuth({ gh: join(env.base, 'gh-introuvable') });
    assert.equal(missing.installed, false);
  } finally { await env.cleanup(); await out.cleanup(); }
});

test('parseReleaseMeta lit les métadonnées cachées dans les notes', () => {
  assert.equal(parseReleaseMeta('notes ordinaires'), null);
  assert.equal(parseReleaseMeta('<!-- winterlight-item\n{"format":1,"id":"a","name":"x \\u003e y"}\n-->').name, 'x > y');
});

test('les routes de bibliothèque de l’éditeur exigent l’en-tête et une origine locale', async () => {
  const env = await setup();
  const dirs = await env.site('auteur');
  await author(dirs);
  const middleware = createLibraryMiddleware({ ...dirs, gh: env.gh, currentHash, reindex: false });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 418; res.end('next'); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, body, headers = { 'X-Winterlight-Editor': '1' }) => fetch(base + path, { method, headers, body });
  try {
    assert.equal((await call('GET', '/__editor/scenes')).status, 418);
    assert.equal((await (await call('GET', '/__editor/library/auth')).json()).user, 'tester');
    assert.equal((await call('POST', '/__editor/library/publish/veillee', '{}', {})).status, 403);
    assert.equal((await call('POST', '/__editor/library/publish/veillee', '{}', { 'X-Winterlight-Editor': '1', Origin: 'https://exemple.com' })).status, 403);
    const published = await call('POST', '/__editor/library/publish/veillee', JSON.stringify({ notes: 'Bonne veillée' }));
    assert.equal(published.status, 201);
    const { tag } = await published.json();
    const listing = await (await call('GET', '/__editor/library')).json();
    assert.deepEqual(listing.items.map(item => item.tag), [tag]);
    assert.equal(listing.items[0].author, 'tester');
    // Même poste : la scène existe déjà → conflit, puis remplacement explicite.
    const conflict = await call('POST', `/__editor/library/install/${tag}`, '{}');
    assert.equal(conflict.status, 409);
    assert.ok((await conflict.json()).conflicts.includes('content/scenes/veillee.json'));
    assert.equal((await call('POST', `/__editor/library/install/${tag}`, JSON.stringify({ overwrite: true }))).status, 200);
    await rm(join(dirs.bakedDir, 'veillee', 'manifest.json'));
    const refused = await call('POST', '/__editor/library/publish/veillee', '{}');
    assert.equal(refused.status, 409);
    assert.match((await refused.json()).error, /Précalculez d'abord/);
  } finally { server.close(); await env.cleanup(); }
});

test('l’empreinte de rendu vient de tools/bake.mjs --hash', async () => {
  assert.match(await bakeHash(), /^[0-9a-f]{16}$/);
});

test('packItem compare aussi l’empreinte de contenu de la variante', async () => {
  const env = await setup();
  try {
    const dirs = await env.site('contenu');
    await author(dirs);
    // Manifeste sans contentHash alors que la variante dépend de fichiers de content/ : périmé.
    await assert.rejects(packItem(dirs.root, { ...dirs, scene: 'veillee', currentHash: async () => ({ codeHash: HASH, contentHash: 'abcdef0123456789' }) }),
      error => error.code === 'STALE_BAKE' && /contenu/.test(error.message));
    const item = await packItem(dirs.root, { ...dirs, scene: 'veillee', currentHash: async () => ({ codeHash: HASH, contentHash: null }) });
    assert.equal(item.meta.contentHash, null);
    await rm(join(item.archive, '..'), { recursive: true, force: true });
  } finally { await env.cleanup(); }
});

test('règles : textes, fichiers, glTF et déclarations', () => {
  assert.deepEqual(textProblems('Nom', 'Veillée au chalet', 80), []);
  assert.ok(textProblems('Nom', 'Visitez www.exemple.com', 80).some(p => p.includes('lien')));
  assert.ok(textProblems('Notes', 'écrivez-moi : alice@example.org', 2000).some(p => p.includes('e-mail')));
  assert.ok(textProblems('Notes', 'appelez le 06 12 34 56 78', 2000).some(p => p.includes('téléphone')));
  assert.ok(textProblems('Nom', 'Noël Star Wars', 80).some(p => p.includes('marque')));
  assert.deepEqual(gltfProblems('a.gltf', { buffers: [{ uri: 'a.bin' }], images: [{ uri: 'data:image/png;base64,AA' }] }), []);
  assert.equal(gltfProblems('a.gltf', { images: [{ uri: 'https://x.test/a.png' }] }).length, 1);
  assert.equal(gltfProblems('a.gltf', { buffers: [{ uri: '../secret.bin' }] }).length, 1);
  assert.equal(gltfProblems('a.gltf', { extensionsUsed: ['EXT_inconnue'] }).length, 1);
  const meta = { name: 'Veillée', author: 'Alice', notes: '', license: 'CC-BY-4.0', rulesVersion: RULES_VERSION };
  assert.equal(checkProposal(meta, [{ path: 'content/scenes/v.json', bytes: 10 }]).ok, true);
  assert.equal(checkProposal({ ...meta, license: 'MIT' }, []).ok, false);
  assert.equal(checkProposal({ ...meta, rulesVersion: 'ancienne' }, []).ok, false);
  assert.equal(checkProposal(meta, [{ path: 'content/models/x.exe', bytes: 10 }]).ok, false);
  assert.equal(checkProposal(meta, [{ path: 'content/models/x.glb', bytes: 500 * 1048576 }]).ok, false);
});

test('proposition : règles exigées, ticket dans le dépôt partagé, acceptation vérifiée puis refus', async () => {
  const env = await setup({ user: 'alice', repos: ['alice/winterlight-library', 'owner/winterlight-library'] });
  try {
    const source = await env.site('auteur');
    await author(source);
    const base = { ...source, gh: env.gh, scene: 'veillee', currentHash, shared: 'owner/winterlight-library' };
    await assert.rejects(propose({ ...base, license: 'CC-BY-4.0' }), error => error.code === 'RULES');
    await assert.rejects(propose({ ...base, accept: RULES_VERSION, license: 'MIT' }), error => error.code === 'LICENSE');
    await assert.rejects(propose({ ...base, accept: RULES_VERSION, license: 'CC0-1.0', notes: 'contact : alice@example.org' }), error => error.code === 'RULES_FAILED');
    const proposed = await propose({ ...base, accept: RULES_VERSION, license: 'CC-BY-4.0', notes: 'Une veillée douce.' });
    assert.equal(proposed.shared, 'owner/winterlight-library');
    assert.equal(proposed.release.repo, 'alice/winterlight-library');
    const pending = await proposals({ shared: 'owner/winterlight-library', gh: env.gh });
    assert.equal(pending.items.length, 1);
    assert.equal(pending.items[0].proposal.license, 'CC-BY-4.0');
    assert.ok(parseProposal(`x <!-- winterlight-proposal\n${JSON.stringify(pending.items[0].proposal)}\n-->`));
    // Rien n'est publié dans le dépôt partagé avant l'acceptation.
    assert.equal((await list({ repo: 'owner/winterlight-library', gh: env.gh, root: source.root })).items.length, 0);
    const accepted = await acceptProposal({ number: pending.items[0].number, shared: 'owner/winterlight-library', gh: env.gh });
    assert.equal(accepted.meta.license, 'CC-BY-4.0');
    const shared = await list({ repo: 'owner/winterlight-library', gh: env.gh, root: source.root });
    assert.equal(shared.items.length, 1);
    assert.equal((await proposals({ shared: 'owner/winterlight-library', gh: env.gh })).items.length, 0);
    // Seconde proposition refusée : ticket fermé, rien de publié en plus.
    await propose({ ...base, accept: RULES_VERSION, license: 'CC0-1.0', date: new Date('2026-12-02T08:00:00Z') }).catch(() => null);
    const again = await proposals({ shared: 'owner/winterlight-library', gh: env.gh });
    if (again.items.length) await rejectProposal({ number: again.items[0].number, reason: 'doublon', shared: 'owner/winterlight-library', gh: env.gh });
    assert.equal((await proposals({ shared: 'owner/winterlight-library', gh: env.gh })).items.length, 0);
    assert.equal((await list({ repo: 'owner/winterlight-library', gh: env.gh, root: source.root })).items.length, 1);
  } finally { await env.cleanup(); }
});
