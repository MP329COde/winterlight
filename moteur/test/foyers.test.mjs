import test from 'node:test'; import assert from 'node:assert/strict'; import { foyers } from '../inventaire/fusion.mjs'; import { aire, compresser } from '../inventaire/masques.mjs';
const w = 100, h = 100, rect = (a, b, c, d, trou) => { const t = new Uint8Array(w * h); for (let y = b; y < d; y++) t.fill(1, y * w + a, y * w + c); if (trou) for (let y = trou[1]; y < trou[3]; y++) t.fill(0, y * w + trou[0], y * w + trou[2]); return compresser(t, w, h); };
test('le trou du feu lu comme une cheminée rejoint la grande ; deux cheminées à côté restent deux', () => {
  const grande = { type: 'cheminée', masque: rect(10, 10, 60, 90, [25, 50, 45, 80]) }, trou = { type: 'cheminée', masque: rect(25, 50, 45, 80) }, autre = { type: 'cheminée', masque: rect(70, 10, 90, 40) };
  const r = foyers([trou, grande, autre]); assert.deepEqual(r, [trou]); assert.equal(aire(grande.masque), 50 * 80);
});

test('les pierres vues dans le cadre d’une cheminée de toit en font partie, pas les rochers du jardin', async () => {
  const { pierresDeCheminee } = await import('../inventaire/fusion.mjs'), conduit = { type: 'cheminée de toit', masque: rect(40, 10, 60, 40) }, pierre = { type: 'rocher', masque: rect(42, 12, 50, 18) }, jardin = { type: 'rocher', masque: rect(10, 80, 20, 90) };
  assert.deepEqual(pierresDeCheminee([conduit, pierre, jardin]), [pierre]);
});
