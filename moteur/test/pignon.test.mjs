import test from 'node:test'; import assert from 'node:assert/strict'; import { pointes, pave } from '../modele/pignon.mjs'; import { compresser } from '../inventaire/masques.mjs';
const masque = bord => { const W = 300, H = 160, bits = new Uint8Array(W * H); for (let x = 20; x < 280; x++) for (let y = 20; y < bord(x); y++) bits[y * W + x] = 1; return compresser(bits, W, H); };
test('le bord bas d’un toit qui monte en pointe puis redescend donne un pignon', () => {
  const [q, ...autres] = pointes(masque(x => x > 130 && x < 250 ? 140 - (60 - Math.abs(x - 190)) : 140)); assert.equal(autres.length, 0);
  assert.ok(Math.abs(q.pointe[0] - 190) < 4 && Math.abs(q.gauche[0] - 130) < 8 && Math.abs(q.droite[0] - 250) < 8, JSON.stringify(q));
});
test('un bord droit, une rive penchée ou une encoche étroite ne donnent rien', () => {
  for (const bord of [() => 140, x => 60 + x / 3, x => x > 140 && x < 152 ? 70 : 140]) assert.deepEqual(pointes(masque(bord)), []);
});
test('le pavé a douze faces tournées vers l’extérieur', () => {
  const t = pave([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]); assert.equal(t.length, 12);
  for (const [u, v, w] of t) { const e = v.map((x, k) => x - u[k]), g = w.map((x, k) => x - u[k]), n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; assert.ok(n.reduce((s, x, k) => s + x * (u[k] - .5), 0) > 0); }
});
test('la branche s’arrête à la gouttière, même si celle-ci continue de descendre un peu', () => {
  const [q] = pointes(masque(x => x >= 190 && x < 250 ? 80 + (x - 190) : x >= 130 && x < 190 ? 80 + (190 - x) : x < 130 ? 140 + (130 - x) / 8 : 140)); assert.ok(q && Math.abs(q.gauche[0] - 130) < 10, JSON.stringify(q));
});
test('au bout d’un toit, la pointe est le pignon de la maison : rien n’est ajouté', () => {
  assert.deepEqual(pointes(masque(x => x >= 190 ? 90 + Math.abs(x - 235) : 140)), []);
});
