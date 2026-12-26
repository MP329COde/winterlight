// Aucune photo ne doit faire planter le moteur ni produire une scène que l'application refuse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { respecterLimites, reduireTrace } from '../sortie/limites.mjs';
import { assainir, compresser } from '../inventaire/masques.mjs';
import { versScene } from '../sortie/scene.mjs';
import { validateSceneData } from '../../src/scene-data.js';

const CAMERA = { champ: 45, inclinaison: 0, roulis: 0, cap: 0 };

test('un tracé trop long est ramené à 64 points, ses deux bouts et sa forme gardés', () => {
  const l = Array.from({ length: 364 }, (_, i) => [i / 100, Math.sin(i / 60), 0]), r = reduireTrace(l);
  assert.equal(r.length, 64); assert.deepEqual(r[0], l[0]); assert.deepEqual(r.at(-1), l.at(-1));
  const distance = (p, a, b) => { const u = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / (u[0] ** 2 + u[1] ** 2))); return Math.hypot(p[0] - a[0] - u[0] * t, p[1] - a[1] - u[1] * t); };
  for (const p of l) assert.ok(Math.min(...r.slice(1).map((b, i) => distance(p, r[i], b))) < .02);
});

test('des éléments hors des limites de l’application deviennent importables', () => {
  const long = Array.from({ length: 200 }, (_, i) => [i, 0, Math.sin(i)]), trou = [[0, 0, 0], [1, 0, 0], [1, 1, 0]];
  const elements = respecterLimites([
    { id: 'guirlande-1', type: 'stringlights', position: [0, 0, 0], params: { points: long } },
    { id: 'guirlande-1', type: 'wall', position: [0, 0, 0], params: { points: [[0, 0, 0], [200, 0, 0], [200, 3, 0]], holes: [...Array.from({ length: 20 }, () => trou), [[0, 0, 0]]] } },
    { id: 'un-identifiant-bien-trop-long-pour-l-application-de-destination-1', type: 'primitive', position: [0, 1, 0], scale: [0, 1, 1], params: { color: '#NaNNaN' } },
    { id: 'vide', name: 'sans type' },
    { id: 'perdu', type: 'primitive', position: [NaN, 0, 0] },
  ]);
  assert.equal(elements.length, 3);
  validateSceneData({ format: 1, id: 'essai-limites', base: 'empty', label: { fr: 'x' }, elements: JSON.parse(JSON.stringify(elements)) });
});

test('une baie éclairée dont aucun carreau ne tient dans son contour reste un vitrage', () => {
  const o = { id: 'fenetre-1', type: 'fenêtre', baie: { axe: 2, valeur: -6, allumee: [230, 180, 110], contour: [[0, 0], [0, 1], [1, 1], [1, 0]], carreaux: [{ u0: 0, u1: 1, y0: 3, y1: 4, cols: 1, rows: 1, clarte: 1 }] }, pieces: [{ couleur: [30, 30, 30], triangles: [] }, { couleur: [220, 170, 90], triangles: [] }] };
  const e = versScene({ metre: 1, objets: [o] }, { id: 'baie-vide', titre: 'Baie', camera: CAMERA, lieu: 'dehors' }).scene.elements;
  assert.equal(e.filter(x => x.type === 'glazing').length, 1);
});

test('un élément sans masque ou au masque vide est écarté de la construction', () => {
  const plein = compresser(Uint8Array.from([1, 1, 0, 0]), 2, 2), vide = compresser(new Uint8Array(4), 2, 2);
  const inv = { elements: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], masques: { a: plein, b: vide } };
  assert.deepEqual(assainir(inv).elements.map(e => e.id), ['a']);
  const sain = { elements: [{ id: 'a' }], masques: { a: plein } };
  assert.equal(assainir(sain), sain);
});
