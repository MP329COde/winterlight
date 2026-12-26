import test from 'node:test';
import assert from 'node:assert/strict';
import { alleeNeige, cheminDegage, clarteLocale } from '../modele/relief.mjs';
import { nappe, sousAmbiance } from '../modele/neige.mjs';

// Vue de dessus : un pixel pour 10 cm ; le chemin fait 1,2 m de large, droit devant.
const W = 400, H = 340, vue = { pixel: ([x, , z]) => [200 + x * 10, -z * 10] };
const masque = { w: W, h: H, plages: Array.from({ length: H }, (_, y) => [y * W + 194, 12]).flat() };


test('un chemin déblayé est creusé entre deux bourrelets, un chemin tassé reste sans bords', () => {
  const creux = alleeNeige({ masques: [masque], vue, metre: 1, degage: 1 }), tasse = alleeNeige({ masques: [masque], vue, metre: 1, degage: 0 });
  const bord = a => Math.max(...Array.from({ length: 40 }, (_, i) => a.hauteur(.6 + i * .01, 5 + i * .1)));
  assert.ok(creux.hauteur(0, 8) < -.03); assert.ok(bord(creux) > .05, `${bord(creux)}`); assert.equal(creux.hauteur(4, 8), 0);
  assert.ok(tasse.hauteur(0, 8) < 0 && tasse.hauteur(0, 8) > -.03); assert.ok(bord(tasse) <= 0);
  assert.equal(creux.sur(0, 8), 1); assert.equal(creux.sur(2, 8), 0);
});

test('de la pierre sous la neige est un chemin dégagé, de la neige tassée non', () => {
  assert.equal(cheminDegage([137, 126, 134], [127, 144, 175]), 1); assert.equal(cheminDegage([119, 136, 171], [124, 139, 170]), 0);
});

test('les ombres bleues de la photo donnent une teinte d’ombre froide, et la nappe la porte', () => {
  const data = new Uint8Array(200 * 200 * 3); for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) data.set(x % 40 < 20 ? [90, 120, 165] : [150, 160, 190], 3 * (y * 200 + x));
  const { froid } = clarteLocale({ width: 200, height: 200, data }, [{ w: 200, h: 200, plages: [0, 40000] }]);
  assert.ok(froid[0] > 1 && froid[2] < 1, `${froid}`);
  const n = nappe({ hauteur: () => 0, ton: () => .6, froid }), [r, v, b] = n.ombres[0][0]; assert.ok(r < v && v < b, `${[r, v, b]}`);
});

test('à l’aube, la neige rend moins de lumière, surtout en rouge et en vert ; sinon rien ne change', () => {
  const p = { ...nappe({ hauteur: () => 0 }), couleur: [200, 210, 230] }, q = sousAmbiance(p, 'dawn'), [r, v, b] = q.ombres[0][0];
  assert.ok(r < .8 && v < .8 && b > .85 && b < 1); assert.equal(sousAmbiance(p, 'blueHour'), p); const mur = { ombres: p.ombres }; assert.equal(sousAmbiance(mur, 'dawn'), mur);
});
