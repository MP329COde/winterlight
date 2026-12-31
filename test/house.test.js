import test from 'node:test';
import { followHouses } from '../src/house/follow.js';
import { storeyHeight } from '../src/house/lifesize.js';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIMITS, cleanPlan } from '../src/house/plan.js';
import { HOUSE_TEMPLATES, templatePlan } from '../src/house/templates.js';
import { parseAnswer, planFromArgs } from '../src/house/ai-schema.js';
import { planFromText } from '../src/house/text.js';
import { planFromScene } from '../src/house/from-scene.js';
import { createSceneData, validateSceneData } from '../src/scene-data.js';
import { referenceFor } from '../src/reference-scenes.js';
import { handleHouse } from '../tools/house-routes.mjs';

test('un plan quelconque est ramené à un plan valable et borné', () => {
  const plan = cleanPlan({ blocks: [{ width: 1e9, depth: -3 }], openings: Array.from({ length: 500 }, () => ({ kind: 'window' })), trim: 'rouge' });
  assert.ok(plan.blocks[0].width <= LIMITS.width && plan.blocks[0].depth >= 1.5);
  assert.ok(plan.openings.length <= LIMITS.openings);
  assert.match(plan.trim, /^#[0-9a-f]{6}$/i);
  assert.equal(new Set(plan.openings.map(o => o.id)).size, plan.openings.length);
  assert.deepEqual(cleanPlan(plan), plan);
  assert.equal(cleanPlan(null).blocks.length, 1);
});

test('chaque maison de départ est un plan stable', () => {
  assert.ok(HOUSE_TEMPLATES.length >= 12);
  for (const { id } of HOUSE_TEMPLATES) assert.deepEqual(cleanPlan(templatePlan(id)), templatePlan(id), id);
});

test('une scène garde le plan de sa maison sur mesure', () => {
  const data = createSceneData({ id: 'essai', base: 'empty', label: 'Essai' });
  data.elements = [{ id: 'maison', type: 'customhouse', position: [0, 0, 0], params: { plan: templatePlan('chalet') } }];
  const [element] = validateSceneData(data).elements;
  assert.equal(element.params.plan.blocks.length, templatePlan('chalet').blocks.length);
});

test('un nouveau fond peut partir d’un décor 3D', () => {
  const data = createSceneData({ id: 'essai', base: 'empty', label: 'Essai' });
  data.base = 'photo-3';
  assert.equal(validateSceneData(data).base, 'photo-3');
  assert.ok(referenceFor({ scene: 'photo', photoIndex: 3 }));
  data.base = 'photo-999';
  assert.throws(() => validateSceneData(data));
});

test('les arguments et les réponses d’une IA complètent un plan', () => {
  const plan = planFromArgs({ template: 'chalet', snow: .2 });
  assert.equal(plan.snow, .2);
  assert.ok(plan.openings.length);
  assert.equal(planFromArgs({ blocks: [{ width: 6 }] }, templatePlan('chalet')).openings.length, 0);
  assert.equal(parseAnswer('Voici : {"blocks":[{"width":7,}],}', templatePlan('vide')).blocks[0].width, 7);
  assert.throws(() => parseAnswer('désolé', templatePlan('vide')));
});

test('une description sans IA choisit la maison et l’ajuste', () => {
  const { plan, understood } = planFromText('chalet en rondins avec toit d’ardoise', templatePlan('vide'));
  assert.equal(plan.blocks[0].roof.finish, 'slate');
  assert.ok(understood.length);
});

test('un relevé du moteur devient une maison modifiable', () => {
  const scene = { elements: [{ type: 'window', position: [-1, 1, 2], params: { width: 1, height: 1.2 } }, { type: 'window', position: [1, 1, 2], params: { width: 1, height: 1.2 } }] };
  const { plan } = planFromScene(scene, templatePlan('vide'));
  assert.equal(plan.openings.filter(o => o.kind === 'window').length, 2);
  assert.throws(() => planFromScene({ elements: [] }, templatePlan('vide')));
});

test('les routes de l’atelier enregistrent des modèles et interrogent l’IA', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'maisons-'));
  let sent;
  const call = async (method, path, body, extra = {}) => {
    let status, value;
    const options = { dir, readBody: async () => Buffer.from(JSON.stringify(body ?? {})), send: (_res, code, data) => { status = code; value = data; }, ...extra };
    assert.equal(await handleHouse({ method }, {}, new URL(`http://x/__editor/${path}`), options), true);
    return { status, value };
  };
  try {
    await call('PUT', 'house/models/mon-chalet', { label: 'Mon chalet', plan: templatePlan('chalet') });
    assert.equal((await call('GET', 'house/models')).value[0].label, 'Mon chalet');
    await call('DELETE', 'house/models/mon-chalet');
    assert.deepEqual((await call('GET', 'house/models')).value, []);
    const provider = async () => ({ fournisseur: 'openai', adresse: 'http://ia.local/v1', modele: 'essai', local: true, cle: '' });
    const reply = async (...args) => { sent = args; return new Response(JSON.stringify({ choices: [{ message: { content: '{"blocks":[{"width":8}]}' } }] })); };
    const answer = await call('POST', 'house/ai', { description: 'large maison' }, { provider, call: reply });
    assert.equal(answer.value.plan.blocks[0].width, 8);
    assert.ok(sent);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('la maison est meublée, et une maison de village se change en maison sur mesure ou en fond', async () => {
  const { cleanPlan } = await import('../src/house/plan.js');
  const { planFromVillage, sceneFromHouse } = await import('../src/house/scene.js');
  const { ELEMENT_TYPES } = await import('../src/scene-data.js');
  const plan = planFromVillage({ ...ELEMENT_TYPES.house.defaults, width: 5, depth: 3, stories: 3 });
  assert.equal(plan.blocks[0].width, 5);
  assert.equal(plan.blocks[0].depth, 3);
  assert.ok(plan.interior.open && plan.interior.items.length > 0);
  // Une pièce vidée à la main le reste.
  assert.deepEqual(cleanPlan({ ...plan, interior: { ...plan.interior, items: [] } }).interior.items, []);
  const scene = sceneFromHouse(plan, { id: 'ma-maison', label: 'Ma maison' });
  assert.equal(scene.elements[0].type, 'customhouse');
  assert.equal(scene.elements[0].params.plan.blocks[0].width, 5);
});

test('les meubles suivent leur maison, et un mur retiré est mémorisé', () => {
  const at = (id, type, position, extra) => ({ id, type, position, rotation: [0, 0, 0], scale: [1, 1, 1], ...extra });
  const before = { elements: [at('maison', 'customhouse', [0, 0, 0]), at('table', 'furniture', [1, 0, 0], { home: 'maison' })] };
  const doc = structuredClone(before);
  doc.elements[0].position = [2, 0, 3]; doc.elements[0].rotation = [0, 90, 0];
  assert.deepEqual(followHouses(before, doc).moved, ['table']);
  assert.deepEqual(doc.elements[1].position, [2, 0, 2]);
  assert.deepEqual(doc.elements[1].rotation, [0, 90, 0]);
  const gone = structuredClone(before); gone.elements.shift();
  assert.deepEqual(followHouses(before, gone).removed, ['table']);
  assert.deepEqual(gone.elements, []);
  assert.deepEqual(cleanPlan({ interior: { removed: ['roof', 'x'] } }).interior.removed, ['roof']);
});

test('les maisons de départ sont à taille d’homme', () => {
  for (const { id, plan } of HOUSE_TEMPLATES) {
    if (id === 'vide') continue;
    assert.ok(storeyHeight(plan) >= 1.5, id);
    for (const door of plan.openings.filter(o => o.kind === 'door')) assert.ok(door.height >= 1.9, `${id} : porte ${door.height}`);
  }
  assert.ok(storeyHeight(templatePlan('cottage')) >= 2.7);
});
