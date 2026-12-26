import test from 'node:test';
import assert from 'node:assert/strict';
import { cimeSeule } from '../modele/dehors.mjs';
import { compresser } from '../inventaire/masques.mjs';

const W = 200, H = 200, vue = { rayon: (u, v) => [(u - 100) / 200, (100 - v) / 200, -1] }, b = new Uint8Array(W * H); for (let y = 20; y < 60; y++) for (let x = 100 - (y - 20) / 4; x < 100 + (y - 20) / 4; x++) b[y * W + Math.round(x)] = 1;
const o = { vue, masque: compresser(b, W, H), D: 20, h: 9 };
test('un arbre vu seulement au-dessus d’un toit a son feuillage en haut', () => { const c = cimeSeule({ ...o, bati: (u, v) => v >= 60 }); assert.ok(c && c.degage > 3.5 && c.degage < 5.2, JSON.stringify(c)); assert.ok(c.l > 1.5 && c.l < 2.8); });
test('un arbre dont rien ne cache le pied reste garni', () => assert.equal(cimeSeule({ ...o, bati: () => false }), null));
test('la berge du fond va du pied des arbres au bord de l’eau', async () => {
  const { berge } = await import('../modele/dehors.mjs'), p = [0, 1, 2].map(i => ({ x: i * 2, y: .8, z: -60, rive: -.01 })), t = berge(p, 1); assert.equal(t.length, 16); const ys = t.flat().map(q => q[1]); assert.ok(Math.max(...ys) < .85 && Math.min(...ys) < .45 && Math.min(...ys) > .3); assert.ok(t.every(([a, b, c]) => (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > -1e-9), 'faces vers le haut'); assert.deepEqual(berge([], 1), []);
});
test('une pierre vue par la vitre est posée au sol, à sa place et à sa taille', async () => {
  const { pierreAuSol } = await import('../modele/dehors.mjs'), v = pierreAuSol({ boite: [90, 115, 110, 120], vue, niveau: 0 }); assert.ok(v && Math.abs(v.x) < 1e-9 && v.z < -10 && v.z > -11 && v.y === 0, JSON.stringify(v)); assert.ok(Math.abs(v.l - 1) < .1 && v.h > .1 && v.h < .4);
  assert.equal(pierreAuSol({ boite: [90, 115, 110, 120], vue, niveau: 0, dehors: () => false }), null); assert.equal(pierreAuSol({ boite: [90, 70, 110, 80], vue, niveau: 0 }), null, 'au-dessus de l’horizon');
});
test('une vasque est posée sur son pied, son bord à la rangée la plus large, sans compter les flammes', async () => {
  const { vasqueAuSol } = await import('../modele/dehors.mjs'), m = new Uint8Array(W * H), bande = (y0, y1, d) => { for (let y = y0; y < y1; y++) m.fill(1, y * W + 100 - d, y * W + 100 + d); }; bande(95, 108, 3); bande(108, 112, 10); bande(112, 116, 6); bande(116, 121, 4);
  const v = vasqueAuSol({ masque: compresser(m, W, H), vue }); assert.ok(v && Math.abs(v.l - 1.03) < .08 && v.h > .4 && v.h < .6 && v.y === 0 && v.z < -10 && v.z > -10.6, JSON.stringify(v));
});
test('les flammes d’un brasero montent jusqu’à la pointe vue sur la photo', async () => {
  const { flammesSur } = await import('../modele/dehors.mjs'), { noeudRouge } = await import('../sortie/lumiere.mjs'), v = flammesSur({ x: 0, y: 0, z: -10, l: 1, h: .5, p: 1 }, [96, 102, 104, 112], vue); assert.ok(v && Math.abs(v.y + v.h - .9) < 1e-9 && Math.abs(v.l - .4) < .01, JSON.stringify(v));
  const f = { width: 100, height: 100, data: new Uint8Array(30000).fill(30) }; assert.equal(noeudRouge(f, [400, 400, 600, 600]), false); for (let y = 58; y < 66; y++) for (let x = 48; x < 53; x++) f.data[3 * (y * 100 + x)] = 160; assert.equal(noeudRouge(f, [400, 400, 600, 600]), true);
});
