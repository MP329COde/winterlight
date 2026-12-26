import test from 'node:test';
import assert from 'node:assert/strict';
import { compresser } from '../inventaire/masques.mjs';
import { dansBoite, ramenerLigne } from '../inventaire/zones.mjs';

test('un élément trouvé dans un recadrage est ramené à sa place dans la photo entière', () => {
  const crop = { w: 4, h: 4, plages: compresser(Uint8Array.from([0,0,0,0, 0,1,1,0, 0,1,1,0, 0,0,0,0]), 4, 4).plages };
  const { line, tete } = ramenerLigne({ mot: 'lamp', vue: [0, 0, 4, 4], elements: [{ score: .9, plages: crop.plages }] }, { taille: [4, 4], outil: 'x' }, { x0: 10, y0: 20, W: 20, H: 30 });
  assert.deepEqual(tete.taille, [20, 30]); assert.deepEqual(line.vue, [10, 20, 14, 24]);
  const bits = new Uint8Array(20 * 30); for (let i = 0; i < 20 * 30; i++) bits[i] = 0; const m = line.elements[0].plages; for (let i = 0; i < m.length; i += 2) bits.fill(1, m[i], m[i] + m[i + 1]);
  assert.equal(bits[21 * 20 + 11], 1); assert.equal(bits[20 * 20 + 11], 0);
});

test('seuls les éléments posés sur la zone sont gardés', () => {
  const W = 100, H = 100, dans = { masque: compresser(Uint8Array.from({ length: W * H }, (_, i) => +((i % W) < 20 && Math.floor(i / W) < 20)), W, H) };
  const dehors = { masque: compresser(Uint8Array.from({ length: W * H }, (_, i) => +((i % W) > 80)), W, H) };
  assert.deepEqual(dansBoite([dans, dehors], [0, 0, 300, 300], W, H), [dans]);
});

import { zonesAExaminer } from '../inventaire/zones.mjs';
test('une grande zone est découpée en cases d’au plus un quart de l’image, seules les cases inexpliquées gardent', () => {
  const W = 90, H = 90, ligne = compresser(Uint8Array.from({ length: W * H }, (_, i) => +(Math.floor(i / W) < 30 && (i % W) >= 30)), W, H);
  const zones = zonesAExaminer([{ boite: [0, 0, 1000, 1000], part: 60 }], { a: ligne }, W, H);
  assert.ok(zones.length >= 1 && zones.length <= 8);
  for (const z of zones) { const [x0, y0, x1, y1] = z.boite; assert.ok((x1 - x0) * (y1 - y0) < 1000 * 1000 / 4); }
  assert.ok(!zones.some(z => z.boite[0] >= 340 && z.boite[3] <= 340));
});
