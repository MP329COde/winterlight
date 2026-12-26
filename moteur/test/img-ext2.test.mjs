import test from 'node:test';
import assert from 'node:assert/strict';
import { port } from '../sortie/port.mjs';
import { reglerFil } from '../sortie/ampoules.mjs';
import { sapinEnneige } from '../sortie/sapin-enneige.mjs';

// Masque fait de rectangles [x0, y0, x1, y1] sur une image de 100 × 100.
const masque = (...r) => ({ w: 100, h: 100, plages: r.flatMap(([x0, y0, x1, y1]) => Array.from({ length: y1 - y0 }, (_, k) => [(y0 + k) * 100 + x0, x1 - x0]).flat()) });

test('une base étroite cachée par un voisin ne fait pas un pin', () => {
  const arbre = masque([30, 0, 70, 70], [48, 70, 52, 100]);
  assert.equal(port(arbre).pin, true);
  assert.equal(port(arbre, { caches: [masque([30, 70, 70, 100])] }).pin, false);
});

test('sur un fil nu, les ampoules ne grossissent pas jusqu’à se toucher', () => {
  const r = reglerFil({ allumes: 100000, longueur: 3, parPixel: 100 });
  assert.ok(r.bulbSize <= 1.1 && r.halo <= 1 && r.density > 9);
});

test('un sapin sans neige vue, ou à boules rouges, reste l’arbre de l’application', () => {
  const o = { type: 'sapin décoré' }, d = { neige: true, l: 2, h: 4, graine: 1 };
  assert.equal(sapinEnneige(o, d, { part: .1 }), null);
  assert.equal(sapinEnneige(o, { ...d, rouge: true }, { part: .5 }), null);
});
