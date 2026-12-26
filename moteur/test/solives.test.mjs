import test from 'node:test'; import assert from 'node:assert/strict'; import { solive } from '../modele/solives.mjs'; import { compresser } from '../inventaire/masques.mjs'; import { poser } from '../modele/formes.mjs';
// Caméra à (0, 1, 0), regard −z.
const W = 1000, H = 600, vue = { rayon: (x, y) => [(x - 500) / 1000, (300 - y) / 1000, -1] };
const silhouette = (x0, x1, z0, z1, y) => { const bits = new Uint8Array(W * H); for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const r = vue.rayon(u + .5, v + .5); if (!(r[1] > 0)) continue; const t = (y - 1) / r[1], x = r[0] * t, z = -t; if (x >= x0 && x <= x1 && z >= z0 && z <= z1) bits[v * W + u] = 1; } return compresser(bits, W, H); };
test('une poutre vue sous un plafond retrouve sa place, son sens et sa longueur', () => {
  const v = solive({ masque: silhouette(.44, .56, -7, -4, 2.09), vue, haut: 2.2, etendue: [[-4, 4], [0, 2.2], [-8, 1]] });
  assert.ok(Math.abs(v.x - .5) < .05 && Math.abs(v.z + 5.5) < .2 && Math.abs(v.l - 3) < .25, JSON.stringify(v));
  assert.ok(Math.abs(Math.abs(v.lacet) - 90) < 4 && Math.abs(v.p - .1) < .04 && Math.abs(v.y - 2.09) < 1e-9);
});
test('rien sous le plafond : pas de poutre', () => { assert.equal(solive({ masque: compresser(new Uint8Array(W * H), W, H), vue, haut: 2.2, etendue: [[-4, 4], [0, 2.2], [-8, 1]] }), null); });
// Une poutre inclinée dans le plan du sol : sa silhouette suit sa direction, et lacet + poser doivent la retrouver parallèle à elle.
const bande = (a, cx, cz, L, Ls, y) => { const bits = new Uint8Array(W * H), c = Math.cos(a), s = Math.sin(a); for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const r = vue.rayon(u + .5, v + .5); if (!(r[1] > 0)) continue; const t = (y - 1) / r[1], x = r[0] * t - cx, z = -t - cz, along = x * c + z * s, across = -x * s + z * c; if (Math.abs(along) <= L / 2 && Math.abs(across) <= Ls / 2) bits[v * W + u] = 1; } return compresser(bits, W, H); };
test('la poutre et son lacet pointent dans la même direction, quel que soit le sens', () => {
  for (const a of [-.4, .4, 1.1]) {
    const v = solive({ masque: bande(a, .2, -5, 2.4, .2, 2.09), vue, haut: 2.2, etendue: [[-4, 4], [0, 2.2], [-8, 1]] });
    assert.ok(v, `pas de poutre pour ${a}`);
    const [[p]] = poser([[[1, 0, 0], [0, 0, 0], [0, 0, 0]]], { lacet: v.lacet }), [px, , pz] = p;
    assert.ok(Math.abs(px * Math.sin(a) - pz * Math.cos(a)) < .08, JSON.stringify({ a, lacet: v.lacet, px, pz }));
    assert.ok(Math.abs(v.y + v.h - 2.2) < 1e-9 && Math.abs(v.x - .2) < .05 && Math.abs(v.z + 5) < .1);
  }
});
// Sans plafond reconnu, le plan est donné par la hauteur mesurée de la poutre elle-même : la place et la longueur restent justes.
test('sans plafond, la poutre se place à sa propre hauteur (plan tiré de sa hauteur, pas d’un plafond)', () => {
  const v = solive({ masque: silhouette(.44, .56, -9, -6, 2.3), vue, haut: 2.41, etendue: [[-4, 4], [0, 3.5], [-12, 1]] });
  assert.ok(v, 'pas de poutre');
  assert.ok(Math.abs(v.x - .5) < .05 && Math.abs(v.z + 7.5) < .2 && Math.abs(v.l - 3) < .25, JSON.stringify(v));
  assert.ok(Math.abs(v.y - 2.3) < 1e-9 && Math.abs(Math.abs(v.lacet) - 90) < 4);
});
