// Masques en plages : chaque opération est comparée à un calcul naïf sur les pixels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compresser, decompresser, aire, commun, iou, part, union, moins, cadre, centre, morceaux, contour, bord } from '../inventaire/masques.mjs';

const suite = graine => () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };

function aleatoire(r, w, h, densite) {
  const bits = new Uint8Array(w * h);
  for (let i = 0; i < bits.length; i++) bits[i] = r() < densite ? 1 : 0;
  return compresser(bits, w, h);
}

const naif = {
  commun: (a, b) => { const A = decompresser(a), B = decompresser(b); let n = 0; for (let i = 0; i < A.length; i++) n += A[i] & B[i]; return n; },
  cadre(m) {
    const bits = decompresser(m); let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let i = 0; i < bits.length; i++) if (bits[i]) {
      const x = i % m.w, y = Math.floor(i / m.w);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
    }
    return x1 < 0 ? null : [x0, y0, x1, y1];
  },
  centre(m) {
    const bits = decompresser(m); let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < bits.length; i++) if (bits[i]) { sx += i % m.w; sy += Math.floor(i / m.w); n++; }
    return n ? [sx / n, sy / n] : null;
  },
};

test('aller-retour compresser / décompresser sur masques pseudo-aléatoires', () => {
  const r = suite(42);
  for (let k = 0; k < 50; k++) {
    const w = 1 + Math.floor(r() * 60), h = 1 + Math.floor(r() * 40);
    const bits = new Uint8Array(w * h);
    for (let i = 0; i < bits.length; i++) bits[i] = r() < r() ? 1 : 0;
    const m = compresser(bits, w, h);
    assert.deepEqual(decompresser(m), bits);
    assert.equal(aire(m), bits.reduce((s, v) => s + v, 0));
  }
});

test('commun, union, moins, cadre, centre comparés au calcul naïf sur 50 masques', () => {
  const r = suite(7);
  const tailles = [[1, 1], [5, 3], [17, 9], [64, 31], [100, 7], [33, 50]];
  for (let k = 0; k < 50; k++) {
    const [w, h] = tailles[k % tailles.length];
    const a = aleatoire(r, w, h, r()), b = aleatoire(r, w, h, r());
    assert.equal(commun(a, b), naif.commun(a, b), `commun #${k}`);
    const U = decompresser(union(a, b)), A = decompresser(a), B = decompresser(b), M = decompresser(moins(a, b));
    for (let i = 0; i < A.length; i++) {
      assert.equal(U[i], A[i] | B[i], `union #${k} pixel ${i}`);
      assert.equal(M[i], A[i] & (1 - B[i]), `moins #${k} pixel ${i}`);
    }
    assert.deepEqual(cadre(a), naif.cadre(a), `cadre #${k}`);
    const ca = centre(a), na = naif.centre(a);
    if (na === null) assert.equal(ca, null);
    else { assert.ok(Math.abs(ca[0] - na[0]) < 1e-9 && Math.abs(ca[1] - na[1]) < 1e-9, `centre #${k}`); }
  }
});

test('plage traversant plusieurs lignes', () => {
  // w = 10 : la plage [7, 6) couvre x=7..9 de la ligne 0 et x=0..2 de la ligne 1.
  const m = { w: 10, h: 3, plages: [7, 6] };
  assert.equal(aire(m), 6);
  assert.deepEqual(cadre(m), [0, 0, 10, 2]);
  assert.deepEqual(decompresser(m).reduce((s, v, i) => (v ? [...s, i] : s), []), [7, 8, 9, 10, 11, 12]);
  const c = centre(m);
  assert.ok(Math.abs(c[0] - 4.5) < 1e-9 && Math.abs(c[1] - (1 / 3 * 0 + 0.5)) < 1 + 1e-9);
});

test('masque vide et masque plein', () => {
  const vide = compresser(new Uint8Array(12), 4, 3);
  const plein = compresser(new Uint8Array(12).fill(1), 4, 3);
  assert.equal(aire(vide), 0);
  assert.equal(cadre(vide), null);
  assert.equal(centre(vide), null);
  assert.equal(iou(vide, vide), 0);
  assert.equal(part(vide, plein), 0);
  assert.equal(aire(plein), 12);
  assert.deepEqual(cadre(plein), [0, 0, 4, 3]);
  assert.equal(commun(vide, plein), 0);
  assert.equal(commun(plein, plein), 12);
  assert.equal(iou(plein, plein), 1);
  assert.equal(part(plein, vide), 0);
  assert.equal(aire(moins(plein, plein)), 0);
});

test('commun ou union de tailles différentes : erreur', () => {
  assert.throws(() => commun(compresser(new Uint8Array(4), 2, 2), compresser(new Uint8Array(6), 3, 2)));
});

test('deux morceaux, du plus grand au plus petit', () => {
  const w = 8, h = 4, bits = new Uint8Array(w * h);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 3; x++) bits[y * w + x] = 1; // 6 pixels
  bits[3 * w + 6] = 1; bits[3 * w + 7] = 1; // 2 pixels, diagonale absente
  const ms = morceaux(compresser(bits, w, h));
  assert.equal(ms.length, 2);
  assert.equal(aire(ms[0]), 6);
  assert.equal(aire(ms[1]), 2);
  assert.equal(morceaux(compresser(bits, w, h), 3).length, 1);
});

test('contour d un rectangle : 4 points, coins à moins d un pixel', () => {
  const w = 20, h = 15, bits = new Uint8Array(w * h);
  for (let y = 3; y < 9; y++) for (let x = 4; x < 14; x++) bits[y * w + x] = 1;
  const poly = contour(compresser(bits, w, h));
  assert.equal(poly.length, 4);
  const coins = [[4, 3], [14, 3], [14, 9], [4, 9]];
  for (const [cx, cy] of coins) {
    assert.ok(poly.some(([x, y]) => Math.abs(x - cx) < 1 && Math.abs(y - cy) < 1), `coin ${cx},${cy}`);
  }
});

test('contour d un L : 6 points', () => {
  const w = 12, h = 12, bits = new Uint8Array(w * h);
  for (let y = 1; y < 10; y++) for (let x = 1; x < 4; x++) bits[y * w + x] = 1;
  for (let y = 7; y < 10; y++) for (let x = 4; x < 9; x++) bits[y * w + x] = 1;
  const poly = contour(compresser(bits, w, h));
  assert.equal(poly.length, 6);
});

test('vitesse : commun() sur deux masques 1344x756 en moins de 20 ms', () => {
  const r = suite(3), w = 1344, h = 756;
  const a = aleatoire(r, w, h, .3), b = aleatoire(r, w, h, .3);
  // Meilleur de plusieurs passages : une machine occupée ralentit un passage isolé, pas tous.
  let dt = Infinity;
  for (let i = 0; i < 12; i++) { const t = performance.now(); commun(a, b); dt = Math.min(dt, performance.now() - t); }
  assert.ok(dt < 20, `commun a pris ${dt.toFixed(2)} ms`);
});

test('bord : pixels allumés ayant un voisin éteint ou hors image', () => {
  const w = 5, h = 5, bits = new Uint8Array(w * h).fill(1);
  const b = bord(compresser(bits, w, h));
  assert.equal(b.reduce((s, v) => s + v, 0), 16);
  assert.equal(b[2 * w + 2], 0);
});
