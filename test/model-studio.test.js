import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Box3, Vector3 } from 'three';
import { buildPartGeometry, partMatrices, recipeStats, validateRecipe, SHAPES, SHAPE_DEFAULTS } from '../src/model-parts.js';
import { recipeToGlb } from '../src/model-glb.js';
import { PALETTES, TEMPLATES, recipeFromTemplate, recolorRecipe } from '../src/model-templates.js';
import { deleteModel, listRecipes, readRecipe, saveModel, saveRecipe } from '../tools/scene-files.mjs';
import { availableItems, exportPack, importPack, inspectPack, installPack, listLibraries, publishPack, remotePacks, saveLibrary } from '../tools/model-packs.mjs';
import { runTool } from '../tools/ai/executor.mjs';

const box = (id = 'caisse', extra = {}) => ({ id, name: { fr: 'Caisse' }, parts: [{ shape: 'box', size: [1, 1, 1], position: [0, .5, 0], ...extra }] });
const temporary = async t => {
  const root = await mkdtemp(join(tmpdir(), 'winterlight-studio-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return join(root, 'content');
};
const load = bytes => new Promise((resolve, reject) => new GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '', resolve, reject));

test('chaque forme produit une géométrie finie, avec normales', () => {
  for (const shape of Object.keys(SHAPES)) {
    const geometry = buildPartGeometry({ shape, ...SHAPE_DEFAULTS[shape] });
    const position = geometry.getAttribute('position');
    assert.ok(position.count >= 3, shape);
    assert.ok([...position.array].every(Number.isFinite), shape);
    assert.equal(geometry.getAttribute('normal').count, position.count, shape);
  }
});

test('les faces d’un prisme et d’un tube regardent vers l’extérieur', () => {
  for (const part of [{ shape: 'extrude', size: [1, 1, 1], outline: [[-1, -1], [1, -1], [1, 1], [-1, 1]] },
    { shape: 'extrude', size: [1, 1, 1], outline: [[-1, -1], [-1, 1], [1, 1], [1, -1]] },
    { shape: 'tube', points: [[0, -1, 0], [0, 1, 0]], radius: .5 }, { shape: 'torus', size: [2, .4, 2] }]) {
    const geometry = buildPartGeometry(part).toNonIndexed(), position = geometry.getAttribute('position');
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    let volume = 0;
    for (let i = 0; i < position.count; i += 3) {
      a.fromBufferAttribute(position, i); b.fromBufferAttribute(position, i + 1); c.fromBufferAttribute(position, i + 2);
      volume += a.dot(b.clone().cross(c)) / 6;
    }
    assert.ok(volume > 0, `${part.shape} : volume signé ${volume}`);
  }
});

test('validation : nombres en texte acceptés, valeurs fausses toutes signalées', () => {
  const ok = validateRecipe({ id: 'a', name: 'Objet', parts: [{ shape: 'sphere', size: ['1', '2', '1'], inconnu: true }] });
  assert.deepEqual(ok.parts[0], { shape: 'sphere', size: [1, 2, 1] });
  assert.throws(() => validateRecipe({ id: 'A B', name: '', parts: [{ shape: 'prisme' }] }), error => error.errors.length === 3);
  assert.throws(() => validateRecipe(box('a', { color: 'rouge' })), /couleur/);
  assert.throws(() => validateRecipe(box('a', { repeat: { count: 500 } })), /copies/);
});

test('répétition en cercle : la première copie reste à la place de la pièce', () => {
  const matrices = partMatrices({ shape: 'box', position: [1, 0, 0], repeat: { count: 4, around: true } });
  const at = matrices.map(m => new Vector3().setFromMatrixPosition(m).toArray().map(v => Math.round(v) || 0));
  assert.deepEqual(at, [[1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 0, 1]]);
});

test('le .glb se relit avec three.js, aux bonnes dimensions', async () => {
  const recipe = box('caisse', { repeat: { count: 3, offset: [2, 0, 0] }, emissive: '#ff0000', emissiveIntensity: 3 });
  const gltf = await load(recipeToGlb(recipe));
  const size = new Box3().setFromObject(gltf.scene).getSize(new Vector3()).toArray().map(v => Math.round(v * 100) / 100);
  assert.deepEqual(size, [5, 1, 1]);
  assert.deepEqual(recipeStats(validateRecipe(recipe)).size, [5, 1, 1]);
});

test('modèles de départ et variantes sont tous valides', () => {
  for (const key of Object.keys(TEMPLATES)) {
    const recipe = validateRecipe(recipeFromTemplate(key, key, key));
    for (const palette of Object.keys(PALETTES)) validateRecipe(recolorRecipe(recipe, palette));
  }
});

test('recettes : .glb régénéré, modèle importé protégé, suppression refusée si utilisé', async t => {
  const dir = await temporary(t);
  await saveRecipe(dir, box(), { create: true });
  assert.equal((await listRecipes(dir))[0].id, 'caisse');
  assert.equal((await readRecipe(dir, 'caisse')).parts.length, 1);
  await assert.rejects(saveRecipe(dir, box(), { create: true }), /existe déjà/);
  await saveModel(dir, 'importe.glb', Buffer.from(recipeToGlb(box('importe'))));
  await assert.rejects(saveRecipe(dir, box('importe')), /modèle importé/);
  await mkdir(join(dir, 'scenes'), { recursive: true });
  await writeFile(join(dir, 'scenes', 's.json'), JSON.stringify({ elements: [{ model: 'content/models/caisse.glb' }] }));
  await assert.rejects(deleteModel(dir, 'caisse.glb'), /utilisé par scenes\/s\.json/);
  assert.equal(await deleteModel(dir, 'caisse.glb', { force: true }), true);
  assert.equal(existsSync(join(dir, 'recipes', 'caisse.json')), false);
});

test('bibliothèque : export puis import vérifié, sans écraser un fichier différent', async t => {
  const source = await temporary(t), target = await temporary(t);
  await saveRecipe(source, box());
  await saveModel(source, 'importe.glb', Buffer.from(recipeToGlb(box('importe'))));
  assert.deepEqual((await availableItems(source)).map(item => item.type), ['recipe', 'model']);
  await saveLibrary(source, { id: 'noel', name: 'Noël', items: [{ type: 'recipe', id: 'caisse' }, { type: 'model', id: 'importe.glb' }] });
  const pack = await exportPack(source, 'noel');
  assert.deepEqual(pack.files.map(file => file.path), ['models/caisse.glb', 'models/importe.glb', 'recipes/caisse.json']);

  const first = await importPack(target, pack);
  assert.equal(first.written.length, 3);
  assert.equal((await listLibraries(target))[0].name, 'Noël');

  await saveRecipe(target, box('caisse', { color: '#ff0000' }));
  const before = await readFile(join(target, 'models', 'caisse.glb'));
  const second = await importPack(target, pack);
  assert.deepEqual(second.kept.sort(), ['models/caisse.glb', 'recipes/caisse.json']);
  assert.deepEqual(await readFile(join(target, 'models', 'caisse.glb')), before);
  assert.equal((await importPack(target, pack, { overwrite: true })).written.length, 2);
});

test('bibliothèque piégée : chemin hors dossier, contenu modifié ou ressource externe refusés', async t => {
  const dir = await temporary(t);
  await saveRecipe(dir, box());
  await saveLibrary(dir, { id: 'b', name: 'B', items: [{ type: 'recipe', id: 'caisse' }] });
  const pack = await exportPack(dir, 'b');
  const withFile = file => ({ ...pack, files: [file] });
  await assert.rejects(inspectPack(dir, withFile({ ...pack.files[0], path: '../x.glb' })), /refusé/);
  await assert.rejects(inspectPack(dir, withFile({ ...pack.files[0], path: 'scenes/x.json' })), /refusé/);
  await assert.rejects(inspectPack(dir, withFile({ ...pack.files[0], data: Buffer.from('x').toString('base64') })), /sha256/);
  const data = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, images: [{ uri: 'https://exemple.test/a.png' }] }));
  const { createHash } = await import('node:crypto');
  await assert.rejects(inspectPack(dir, withFile({ path: 'models/x.gltf', data: data.toString('base64'), sha256: createHash('sha256').update(data).digest('hex') })), /externe/);
});

test('outils IA : créer, relire, retoucher un objet et en faire une bibliothèque sans Blender', async t => {
  const dir = await temporary(t);
  const ctx = { dir, config: {}, state: { scene: null } };
  const made = await runTool('build_model', { name: 'Grande caisse', engine: 'native', parts: box().parts }, ctx);
  assert.match(made.text, /id grande-caisse/);
  assert.match((await runTool('get_model', { id: 'grande-caisse' }, ctx)).text, /"triangles":12/);
  await runTool('build_model', { id: 'grande-caisse', name: 'Grande caisse', engine: 'native', parts: [...box().parts, ...box().parts] }, ctx);
  assert.equal((await readRecipe(dir, 'grande-caisse')).parts.length, 2);
  await assert.rejects(runTool('build_model', { id: 'absent', name: 'x', parts: box().parts }, ctx), /introuvable/);
  await runTool('save_library', { name: 'Mes caisses', items: [{ type: 'recipe', id: 'grande-caisse' }] }, ctx);
  assert.match((await runTool('get_catalog', { section: 'libraries' }, ctx)).text, /mes-caisses/);
  assert.match((await runTool('export_library', { id: 'mes-caisses' }, ctx)).text, /\.wlpack/);
});

// Faux `gh` : les releases sont des dossiers locaux, rien ne sort de la machine.
const FAKE_GH = `
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
const [state, ...args] = process.argv.slice(2);
const opt = name => args[args.indexOf(name) + 1];
const [a, b, tag] = args;
if (a === 'repo') console.log('{}');
else if (b === 'create') {
  mkdirSync(join(state, tag)); copyFileSync(args[3], join(state, tag, basename(args[3])));
  writeFileSync(join(state, tag, 'release.json'), JSON.stringify({ tagName: tag, body: opt('--notes') }));
  console.log('https://exemple.test/' + tag);
} else if (b === 'list') console.log(JSON.stringify(readdirSync(state).filter(n => n !== 'gh.mjs').map(tagName => ({ tagName, isDraft: false }))));
else if (b === 'view') console.log(readFileSync(join(state, tag, 'release.json'), 'utf8'));
else for (const n of readdirSync(join(state, tag)).filter(n => n.endsWith('.wlpack'))) copyFileSync(join(state, tag, n), join(opt('--dir'), n));
`;

test('bibliothèque : publiée, listée puis installée ailleurs (faux gh)', async t => {
  const source = await temporary(t), target = await temporary(t);
  const state = await mkdtemp(join(tmpdir(), 'winterlight-gh-'));
  t.after(() => rm(state, { recursive: true, force: true }));
  await writeFile(join(state, 'gh.mjs'), FAKE_GH);
  const options = { repo: 'moi/bibliotheque', gh: [process.execPath, join(state, 'gh.mjs'), state] };
  await saveRecipe(source, box());
  await saveLibrary(source, { id: 'noel', name: 'Noël', items: [{ type: 'recipe', id: 'caisse' }] });
  const published = await publishPack(source, 'noel', options);
  assert.match(published.tag, /^pack-noel-\d{8}-\d{4}$/);
  const remote = await remotePacks(options);
  assert.deepEqual(remote.items.map(item => [item.name, item.items]), [['Noël', 1]]);
  assert.equal((await installPack(target, published.tag, options)).written.length, 2);
  assert.equal((await readRecipe(target, 'caisse')).parts.length, 1);
  await assert.rejects(installPack(target, '--repo=x', options), /invalide/);
});
