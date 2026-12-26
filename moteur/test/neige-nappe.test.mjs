import test from 'node:test'; import assert from 'node:assert/strict'; import { neigeSurPlan } from '../modele/banquise.mjs'; import { epaisseurNeige } from '../sortie/scene.mjs'; import { versGlb } from '../io/glb.mjs'; import { compresser } from '../inventaire/masques.mjs';
const W = 200, H = 200, vue = { pixel: ([x, , z]) => [x, z] };
const data = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(x < 100 ? (y < 100 ? [200, 210, 230] : [140, 150, 180]) : [60, 70, 90], 3 * (y * W + x));
const masque = compresser(Uint8Array.from({ length: W * H }, (_, i) => i % W < 100 ? 1 : 0), W, H);

test('la nappe prend les teintes vues sur la photo et son bord est transparent', () => {
  const h = neigeSurPlan({ photo: { data, width: W, height: H }, masque, neige: [200, 210, 230], surRive: () => false, vue, eau: 0, metre: 1 });
  const clair = h.ton(50, -40), ombre = h.ton(50, -160);
  assert.equal(clair.length, 4); assert.equal(clair[3], 1); assert.ok(ombre[0] < clair[0] * .7, 'la neige plus sombre sur la photo reste plus sombre');
  assert.equal(h.ton(160, -100)[3], 0);
  const a = Array.from({ length: 60 }, (_, i) => h.ton(70 + i, -100)[3]); assert.ok(a.some(v => v > 0 && v < 1)); assert.ok(a.every((v, i) => !i || v <= a[i - 1] + 1e-9));
});

test('une quatrième valeur par sommet est écrite comme une opacité', () => {
  const t = [[[0, 0, 0], [1, 0, 0], [0, 0, 1]]], glb = versGlb([{ id: 'n', type: 'neige au sol', pieces: [{ couleur: [200, 200, 200], triangles: t, normales: [[[0, 1, 0], [0, 1, 0], [0, 1, 0]]], ombres: [[[1, 1, 1, 0], [1, 1, 1, .5], [1, 1, 1, 1]]] }] }]);
  const json = JSON.parse(Buffer.from(glb).subarray(20, 20 + Buffer.from(glb).readUInt32LE(12)).toString());
  assert.equal(json.accessors[json.meshes[0].primitives[0].attributes.COLOR_0].type, 'VEC4'); assert.equal(json.materials[0].alphaMode, 'BLEND');
});

test('des sapins vus chargés de neige portent des paquets plus épais, à la mesure de leur part', () => {
  assert.equal(epaisseurNeige([]), 1); assert.equal(epaisseurNeige([false, false]), 1); assert.equal(epaisseurNeige([true, false]), 1.1); assert.equal(epaisseurNeige([true, true]), 1.2);
});
