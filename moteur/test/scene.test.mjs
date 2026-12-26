// La sortie passe le validateur de Winterlight et se relit objet par objet. Le validateur est lu, jamais importé par le moteur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interieurPeint, rameaux, versScene } from '../sortie/scene.mjs';
import { boiteDe, pave, poser } from '../modele/formes.mjs';
const valider = await import('../../src/scene-data.js').then(m => m.validateSceneData, () => null);
const objet = (id, type, v) => ({ id, type, volume: v, pieces: [{ couleur: [120, 80, 40], triangles: poser(pave(v.l, v.h, v.p), { position: [v.x, v.y, v.z], lacet: v.lacet }) }] });
const vol = (x, z, l, h, p, lacet = 0) => ({ x, y: 0, z, l, h, p, lacet });
const resultat = { metre: 1.6, objets: [objet('canape-1', 'canapé', vol(-1, -2, 1.3, .5, .6, 30)), objet('cadeau-1', 'cadeau', vol(0, -3, .2, .1, .2, 12)), objet('sapin-decore-1', 'sapin décoré', vol(1, -4, 1, 1.6, 1)), objet('poutre-1', 'poutre', vol(0, -3, 4, .1, .1)), { id: 'mur-1', type: 'mur', paroi: { axe: 2, valeur: -5, long: [-1.5, 1.5], vert: [0, 2], epaisseur: .05, trous: [{ a: -1, b: 0, bas: 0, haut: 1.5 }, { a: -.5, b: .5, bas: .5, haut: 1 }] }, pieces: [{ couleur: [200, 180, 150], triangles: poser(pave(3, 2, .05), { position: [0, 0, -5] }) }] }, objet('rocher-1', 'rocher', vol(-1, -2, 1.3, .5, .6, 30))] };
const { scene, modeles } = versScene(resultat, { id: 'essai-photo', titre: 'Essai', camera: { champ: 45, inclinaison: 0, roulis: 0, cap: 0 }, lieu: 'dedans' });

test('un élément nommé par objet, types natifs d’abord', () => { assert.deepEqual(scene.elements.map(e => e.type), ['furniture', 'gift', 'tree', 'primitive', 'wall', 'model', 'model']); assert.ok(scene.elements.every(e => /\S+ \d+( : lames)?$/.test(e.name))); });
test('validateSceneData accepte la scène', { skip: !valider }, () => { const s = valider(scene, { expectedId: 'essai-photo' }); assert.equal(s.elements.length, 7); });
test('le GLB d’un objet est centré, droit et en mètres', () => { const { min, max } = boiteDe(modeles.find(m => !m.id.endsWith('-lames')).pieces[0].triangles); [1.3 * 1.6, .5 * 1.6, .6 * 1.6].forEach((t, k) => assert.ok(Math.abs(max[k] - min[k] - t) < 1e-6)); assert.ok(Math.abs(min[1]) < 1e-9 && Math.abs(min[0] + max[0]) < 1e-9); });
test('la caméra regarde devant, à sa hauteur', () => { assert.equal(scene.camera.position[1], 1.6); assert.ok(scene.camera.target[2] < 0 && scene.camera.fov === 45); });
test('un mur garde ses points en face de la caméra et ses ouvertures sans chevauchement', () => {
  const w = scene.elements[4], [a, b, c] = w.params.points, n = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  assert.ok(n > 0, 'sens antihoraire vu depuis la caméra'); assert.equal(w.params.holes.length, 1); assert.ok(w.params.holes[0].every(p => p[1] > 0)); assert.equal(w.position[2], -8);
});
test('une scène plus basse que le sol du studio remonte d’un bloc, caméra comprise', () => {
  const eau = { id: 'eau-1', type: 'eau', dalle: { contour: [[-5, 2], [5, 2], [5, 12], [-5, 12]], y: -.5, epaisseur: .05 }, pieces: [{ couleur: [120, 140, 170], triangles: [] }] }, r = versScene({ metre: 2, objets: [eau, objet('rocher-1', 'rocher', vol(0, -3, .4, .3, .4))] }, { id: 'lac', titre: 'Lac', camera: { champ: 45, inclinaison: 0, roulis: 0, cap: 0 }, lieu: 'dehors' }).scene;
  const [l, p] = r.elements; assert.equal(l.type, 'icelake'); assert.ok(Math.abs(l.position[1] - .03) < 1e-9); assert.ok(Math.abs(p.position[1] - 1.03) < 1e-9); assert.ok(Math.abs(r.camera.position[1] - 3.03) < 1e-9); if (valider) valider(r, { expectedId: 'lac' });
});
test('une baie sur un mur de côté garde sa largeur et regarde vers la caméra', () => {
  for (const [valeur, angle] of [[-3, 90], [3, -90]]) { const o = { id: 'f-1', type: 'fenêtre', baie: { axe: 0, valeur, contour: [[-6, .5], [-5, .5], [-5, 1.5], [-6, 1.5]] }, pieces: [{ couleur: [30, 30, 30], triangles: [] }, { couleur: [220, 170, 90], triangles: [] }] }, e = versScene({ metre: 2, objets: [o] }, { id: 'baie', titre: 'Baie', camera: { champ: 45, inclinaison: 0, roulis: 0, cap: 0 }, lieu: 'dehors' }).scene.elements[0];
    assert.equal(e.type, 'glazing'); assert.deepEqual(e.rotation, [0, angle, 0]); assert.deepEqual(e.position, [valeur * 2, 1, -11]); assert.deepEqual(e.params.points, [[-1, 0, 0], [-1, 2, 0], [1, 2, 0], [1, 0, 0]]); }
});
test('un mur de bois porte ses lames, à sa place', () => { const w = scene.elements.find(e => e.type === 'wall'), l = scene.elements.find(e => e.id === `${w.id}-lames`); assert.ok(l); assert.deepEqual(l.position, w.position); assert.equal(w.params.texture, undefined); });

test('une boîte native est posée à son pied, sans décalage d’une demi-hauteur', () => { const p = scene.elements.find(e => e.type === 'primitive'), g = scene.elements.find(e => e.type === 'gift'); assert.ok(Math.abs(p.position[1] - g.position[1]) < .05, `${p.position[1]} ${g.position[1]}`); });

test('une guirlande épaisse et sombre a des branches, un fil d’ampoules non', async () => {
  const { verdure } = await import('../sortie/scene.mjs'), masque = { w: 10, h: 1, plages: [0, 10] }, photo = n => ({ width: 10, height: 1, data: Uint8Array.from({ length: 30 }, (_, i) => i < n * 3 ? 30 : 200) });
  assert.equal(verdure(photo(6), masque, .11), true); assert.equal(verdure(photo(6), masque, .06), false); assert.equal(verdure(photo(2), masque, .11), false);
});

test('un brasero n’a qu’un feu, un foyer sans brasero garde le sien', () => {
  const f = l => versScene({ metre: 1.6, objets: l }, { id: 'feu', titre: 'Feu', camera: { champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, lieu: 'dehors' }).scene.elements.map(e => e.type), b = objet('brasero-1', 'brasero', vol(0, -4, .8, .6, .8)), a = objet('flammes-1', 'flammes', vol(.2, -4, .4, .5, .4));
  assert.ok(f([b, a]).includes('brazier') && !f([b, a]).includes('campfire')); assert.ok(f([a]).includes('campfire'));
});
test('un arbre nu élancé et haut reste un arbre natif, agrandi', () => {
  const e = versScene({ metre: 1, objets: [objet('arbre-nu-1', 'arbre nu', vol(0, -20, 3, 14, 3))] }, { id: 'a', titre: 'A', camera: { champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, lieu: 'dehors' }).scene.elements.find(e => e.type === 'deciduous'); assert.equal(e.params.species, 'birch'); assert.ok(Math.abs(e.scale[1] * e.params.height - 14) < .05);
});
test('aucune vitre ne peint un sapin ou une silhouette que la photo ne montre pas', () => {
  const v = Array.from({ length: 12 }, (_, k) => interieurPeint(`fenetre-${k}`, [200, 140, 80])); assert.ok(v.every(x => [6, 12, 16, 30].includes(x.variant))); assert.ok(new Set(v.map(x => x.variant)).size > 2, 'intérieurs variés');
  assert.ok(interieurPeint('fenetre-1', [220, 170, 100]).glow > interieurPeint('fenetre-1', [110, 75, 45]).glow, 'une vitre claire éclaire plus');
});
test('une guirlande fine et sombre a des rameaux courts et foncés', () => { const a = rameaux(.06, [60, 45, 25]), b = rameaux(.16, [130, 130, 120]); assert.ok(a.foliageSize < b.foliageSize); assert.ok(a.foliageTint < b.foliageTint); });

test('un mur clair jauni par une lampe est enduit, un mur de bois reste en lames', async () => {
  const { murClair } = await import('../sortie/scene.mjs'); for (const c of [[230, 181, 130], [188, 144, 103], [171, 136, 110], [235, 235, 232]]) assert.ok(murClair(c)); for (const c of [[120, 74, 42], [107, 63, 34], [127, 78, 41], [200, 130, 70], [90, 80, 72]]) assert.ok(!murClair(c));
});
