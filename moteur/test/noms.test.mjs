import test from 'node:test'; import assert from 'node:assert/strict'; import { dossierCourt } from '../sortie/scene.mjs'; import { validModelPath } from '../../src/scene-data.js';
test('un long nom de photo et un long nom d’élément restent sous la limite des modèles de Winterlight', () => {
  const d = dossierCourt('photo3d-gemini-generated-image-84kbcn84k'), e = 'a'.repeat(44) + '-123';
  assert.ok(d.length <= 26); assert.ok(validModelPath(`content/models/${d}-${e}.glb`));
  assert.equal(dossierCourt('photo3d-p1'), 'photo3d-p1'); assert.notEqual(dossierCourt('photo3d-gemini-generated-image-aaaa'), dossierCourt('photo3d-gemini-generated-image-bbbb'));
});

test('dehors, le pied du sapin s’enfonce dans la neige ; dedans, il reste posé', async () => {
  const { versScene } = await import('../sortie/scene.mjs'), o = { id: 'sapin-decore-1', type: 'sapin décoré', volume: { x: 0, y: 0, z: -6, l: 1.2, h: 2, p: 1.2 }, pieces: [{ couleur: [30, 80, 40], triangles: [[[0, 0, -6], [1, 0, -6], [0, 1, -6]]] }] };
  const arbre = lieu => versScene({ objets: [structuredClone(o)], metre: 1 }, { id: 'x', titre: 'x', camera: {}, lieu }).scene.elements.find(e => e.type === 'tree');
  assert.ok(arbre('dehors').position[1] < 0); assert.ok(arbre('dehors').params.height > 2); assert.equal(arbre('dedans').position[1], 0);
});

test('une chaussette a une jambe, un pied et un revers, dans son encombrement', async () => {
  const { OBJETS } = await import('../modele/fabriques/objets.mjs'), pts = OBJETS.chaussette({ l: .22, h: .4, p: .06, couleur: [120, 20, 20] }).flatMap(x => x.triangles).flat();
  const bornes = k => [Math.min(...pts.map(p => p[k])), Math.max(...pts.map(p => p[k]))];
  assert.ok(Math.abs(bornes(0)[0] + .11) < 1e-6 && Math.abs(bornes(0)[1] - .11) < 1e-6); assert.ok(Math.abs(bornes(1)[0]) < 1e-6 && Math.abs(bornes(1)[1] - .4) < 1e-6); assert.ok(bornes(2)[1] <= .03 + 1e-6);
  assert.ok(pts.filter(p => p[1] > .2 && p[1] < .3).every(p => p[0] > -.03), 'la jambe est plus étroite que le pied');
});
