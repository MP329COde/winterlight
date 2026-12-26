import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, composeScene, footprint } from '../src/ai/compose.js';
import { planFixes } from '../src/ai/fix.js';
import { applyOperation } from '../src/ai/scene-ops.js';
import { createSceneData } from '../src/scene-data.js';
import { asksRemoval, intentOf, isAddition, isCompact, promptFor, toolsFor } from '../src/ai/profiles.js';
import { TOOLS } from '../src/ai/tools.js';
import { commandChanges, findTargets, parseCommand, scopeOf } from '../src/ai/commands.js';
import { OBJECT_KINDS, buildObject, kindOf } from '../src/ai/objects.js';
import { planGarland, roofPoints } from '../src/ai/garland.js';
import { blinkLevel, wirePoints } from '../src/garland-wire.js';
import { planRoom } from '../src/ai/room.js';
import { validateRecipe } from '../src/model-parts.js';
import { sculpt } from '../src/ai/sculpt.js';
import { allow, newPipeline, record, review, skip } from '../src/ai/stages.js';
import { inZone, planCleanup } from '../src/ai/optimize.js';

const empty = () => createSceneData({ id: 'essai', base: 'empty', label: 'Essai' });
const element = (id, name, more = {}) => ({ id, name, type: 'model', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: {}, ...more });

test('chaque composition est une scène valide, qui laisse l’existant en place', () => {
  for (const theme of THEMES) {
    const plan = composeScene({ theme });
    const done = applyOperation(empty(), 'add_elements', { elements: plan.elements });
    assert.equal(done.doc.elements.length, plan.elements.length, theme);
    assert.ok(plan.elements.length <= 150 && plan.elements.filter(item => item.type === 'light').length <= 8, theme);
    const existing = [element('grand', 'Grand', { type: 'house', position: [0, 0, -6], params: { width: 7, depth: 5 } })];
    const around = composeScene({ theme: 'forest', existing });
    for (const item of around.elements.filter(item => item.type === 'conifer')) assert.ok(Math.hypot(item.position[0], item.position[2] + 6) >= (footprint(item) + footprint(existing[0])) * .9);
  }
});

test('les défauts mesurables sont corrigés sans rien supprimer', () => {
  const elements = [element('a', 'A', { position: [0, 1, 0] }), element('b', 'B', { position: [0, 0, -3] })];
  const items = [{ id: 'a', box: { min: [-.5, 1, -.5], max: [.5, 2, .5] }, visible: true }, { id: 'b', box: { min: [-.5, 0, -3.5], max: [.5, 1, -2.5] }, visible: true }];
  const plan = planFixes({ elements, items, camera: { position: [0, 2, 8], target: [0, 1, 0] }, light: { mean: .03, dark: .8, clipped: 0 } });
  assert.equal(plan.updates.find(change => change.id === 'a').position[1], 0);
  assert.ok(plan.settings.exposure > 1);
});

test('la demande choisit les outils ; « nocturne » n’est pas une retouche', () => {
  assert.equal(intentOf('Crée un village de Noël avec une ambiance nocturne', { elements: 4 }), 'outdoor');
  assert.equal(intentOf('Tourne l’escalier', { elements: 4 }), 'edit');
  assert.ok(isAddition('Ajoute une guirlande sur la cheminée') && !isAddition('Ajoute de l’ambiance à toute la scène'));
  assert.ok(asksRemoval('supprime le banc') && !asksRemoval('ajoute un banc'));
  assert.ok(isCompact('lfm3-1.7b', { size: 1.8e9 }) && !isCompact('qwen/qwen4-35b-a3b', { size: 37e9 }));
  assert.ok(toolsFor(TOOLS, { intent: 'outdoor', compact: true }).length <= 18);
  assert.doesNotMatch(promptFor({ intent: 'room', compact: true }), /1\) compose_scene/);
});

test('un ordre simple est exécuté sur le seul objet désigné', () => {
  const list = [element('escalier', 'Escalier'), element('sapin-1', 'Sapin 1', { type: 'conifer' }), element('sapin-2', 'Sapin 2', { type: 'conifer' }), element('table', 'Table basse')];
  assert.deepEqual(findTargets('l’escalier', list), ['escalier']);
  const flip = parseCommand('Inverse le sens de l’escalier', list);
  assert.equal(commandChanges(flip, list).args.updates[0].rotation[1], -180);
  assert.equal(commandChanges(parseCommand('déplace la table vers la droite de 2 m', list), list, { position: [0, 2, 8], target: [0, 1, 0] }).args.updates[0].position[0], 2);
  assert.equal(parseCommand('supprime le sapin', list), null, 'ambigu : deux sapins');
  assert.deepEqual(parseCommand('supprime les sapins', list).ids, ['sapin-1', 'sapin-2']);
  assert.equal(parseCommand('tourne la table et ajoute un sapin', list), null);
  assert.deepEqual(scopeOf('rends la table plus sombre', list), ['table']);
  assert.equal(scopeOf('améliore la scène', list), null);
});

test('chaque genre d’objet donne une recette valide aux dimensions demandées', () => {
  for (const kind of OBJECT_KINDS) validateRecipe({ id: 'x', name: 'x', parts: buildObject({ kind, color: '#aa3322', material: 'bois' }).parts });
  assert.equal(kindOf('Lampe de table'), 'lamp');
  assert.equal(kindOf('Table basse'), 'coffeetable');
  assert.deepEqual(buildObject({ kind: 'table', size: [2, .8, 1] }).size, [2, .8, 1]);
});

test('une guirlande couvre tout le bord visé', () => {
  const box = { min: [-4, 0, -2], max: [4, 2, -1.6] };
  const world = item => item.params.points.map(point => point.map((v, k) => v + item.position[k]));
  const [top] = planGarland({ style: 'top', box });
  assert.ok(Math.abs(world(top)[1][0] - world(top)[0][0] - 8) < .01);
  const [ceiling] = planGarland({ style: 'ceiling', room: { width: 10, depth: 8, height: 4 }, colors: 'yellow', blink: 'blink' });
  assert.equal(world(ceiling).length, 4);
  assert.ok(world(ceiling).every(point => Math.abs(point[1] - 3.82) < .01));
  assert.equal(ceiling.params.colors, 'custom');
  const added = applyOperation(empty(), 'add_elements', { elements: [ceiling, ...planGarland({ style: 'around', box: { min: [0, 0, 0], max: [.3, 2, .3] } })] });
  const stored = added.doc.elements[0].params;
  assert.deepEqual([stored.blink, stored.points.length], ['blink', 4]);
  const wire = wirePoints(ceiling.params.points, .2);
  assert.ok(wire.length > 30 && Math.min(...wire.map(point => point[1])) < -.1, 'festons');
  assert.ok(blinkLevel('blink', 0, 0) > 1 && blinkLevel('blink', 1, 0) < .2);
});

test('l’escalier monte du côté demandé', () => {
  const yaw = direction => planRoom({ stairs: true, stairs_direction: direction }).pieces.find(piece => piece.key === 'escalier').yaw;
  assert.deepEqual(['right', 'back', 'left'].map(yaw), [0, 90, 180]);
});

test('un objet se modélise par relations, sans coordonnées', () => {
  const parts = sculpt([{ name: 'corps', shape: 'sphere', size: [.6] }, { name: 'tête', shape: 'sphere', size: [.3], on: 'corps' },
    { name: 'oeil', shape: 'sphere', size: [.04], on: 'tête', side: 'front', offset: [.06, 0, 0], mirror: 'x' },
    { name: 'bouton', shape: 'sphere', size: [.04], on: 'corps', side: 'front', repeat: { count: 3, step: [0, .1, 0] } },
    { name: 'pot', shape: 'revolve', size: [.2, .2, .2], on: 'tête', profile: [[0, 0], [1, 0], [.8, 1]] }]);
  assert.equal(parts.length, 8);
  assert.ok(parts[1].position[1] > parts[0].position[1] + .3 && Math.abs(parts[2].position[0] + parts[3].position[0]) < .001);
  validateRecipe({ id: 'x', name: 'x', parts });
  assert.throws(() => sculpt([{ name: 'a', size: [1], on: 'rien' }]), /pas encore décrit/);
});

test('le ménage masque le superflu et laisse le reste', () => {
  const camera = { position: [0, 2, 8], target: [0, 1.5, 0], fov: 55 };
  const elements = [element('vu', 'Vu'), element('double', 'Double'), element('loin', 'Loin'), element('derriere', 'Derrière')];
  const at = (id, x, z) => ({ id, box: { min: [x - .5, 0, z - .5], max: [x + .5, 1, z + .5] } });
  const items = [at('vu', 0, 0), at('double', 0, 0), at('loin', 40, 0), at('derriere', 0, 20)];
  assert.deepEqual(planCleanup({ elements, items, camera }).map(item => item.id).sort(), ['derriere', 'double', 'loin']);
  assert.deepEqual(inZone({ items: [at('vu', 0, 0), at('cote', 3, 0)], camera, zone: [.4, 0, .6, 1] }), ['vu']);
});

test('sur une maison, la guirlande suit le toit', () => {
  const house = element('chalet', 'Chalet', { type: 'house', position: [0, 0, -4], params: { width: 5, depth: 4, stories: 2 } });
  const [left, apex, right] = roofPoints(house, { rise: .3, over: .6 });
  assert.ok(apex[1] > left[1] + 1 && Math.abs(left[0] + right[0]) < .01 && left[2] > -1.5);
});

test('le modelage accepte les positions, reflète les inclinaisons et met à la hauteur', () => {
  const parts = sculpt([{ name: 'corps', size: [.4, .4, .9], position: [0, .7, 0] }, { name: 'bois', shape: 'cylinder', size: [.03, .4, .03], on: 'corps', offset: [.1, 0, 0], tilt: [0, 0, 20], mirror: 'x' }], { height: 1.5 });
  assert.deepEqual(parts.slice(1).map(part => part.rotation[2]), [20, -20]);
  const top = Math.max(...parts.map(part => part.position[1] + part.size[1] / 2));
  assert.ok(Math.abs(top - 1.5) < .01, String(top));
});

test('les corrections ne se répètent pas et laissent les objets accrochés', () => {
  const house = element('maison', 'Maison', { type: 'house', params: { width: 5, depth: 4 } });
  const elements = [house, element('ami', 'Ami', { type: 'nutcracker', position: [1, 0, 1] }), element('bas', 'Bas', { type: 'stocking', position: [0, 1, 1] })];
  const items = [{ id: 'maison', box: { min: [-3, 0, -2], max: [3, 4, 2] } }, { id: 'ami', box: { min: [.8, 0, .8], max: [1.2, 1, 1.2] } }, { id: 'bas', box: { min: [-.2, 1, .9], max: [.2, 1.5, 1.1] } }];
  const first = planFixes({ elements, items });
  assert.deepEqual(first.updates.map(change => change.id), ['ami']);
  const moved = first.updates[0].position[2] - 1;
  items[1].box.min[2] += moved; items[1].box.max[2] += moved;
  assert.deepEqual(planFixes({ elements: [house, { ...elements[1], position: first.updates[0].position }, elements[2]], items }).updates, []);
});

test('les étapes s’enchaînent dans l’ordre et exigent un regard critique', () => {
  const pipe = newPipeline();
  assert.throws(() => allow(pipe, 'build'), /Plan dessiné/);
  assert.throws(() => review(pipe, { differences: [], verdict: 'ok' }), /construit/);
  record(pipe, 'draw');
  assert.throws(() => review(pipe, { differences: [], verdict: 'ok' }), /Trop rapide/);
  assert.throws(() => review(pipe, { differences: [], verdict: 'ok' }), /Regarde/);
  record(pipe, 'zoom');
  assert.match(review(pipe, { differences: ['le faîte est trop bas'], verdict: 'corriger' }), /écart/);
  assert.throws(() => review(pipe, { differences: [], verdict: 'ok' }), /rien corrigé/);
  record(pipe, 'draw');
  assert.match(review(pipe, { differences: [], verdict: 'ok' }), /corps de bâtiment/);
  record(pipe, 'draw');
  assert.equal(pipe.built, false);
  assert.match(skip(pipe, 'rien'), /les toits/);
});
