import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ajusterVolume, grille, silhouette } from '../modele/volume.mjs';
import { viseur } from '../modele/nuage.mjs';
import { compresser } from '../inventaire/masques.mjs';

const W = 960, H = 540, vue = viseur({ champ: 50, inclinaison: -6, roulis: 0, cap: 25 }, W, H);
// Point du sol visible au pixel (420, 380) : l'objet d'essai est toujours dans l'image.
const R = vue.rayon(420, 380), T = -1 / R[1], X0 = R[0] * T, Z0 = R[2] * T;
function peindre(boites) { const b = new Uint8Array(W * H); for (const contour of boites.map(x => silhouette(vue, x))) for (let y = 0; y < H; y++) { const l = []; contour.forEach((p, i) => { const q = contour[(i + 1) % contour.length]; if (p[1] <= y + .5 !== q[1] <= y + .5) l.push(p[0] + (y + .5 - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }); if (l.length === 2) for (let x = Math.max(0, Math.round(Math.min(...l))); x < Math.min(W, Math.max(...l)); x++) b[y * W + x] = 1; } return b; }
const vrai = { x: X0, y: 0, z: Z0, l: 1.3, h: .5, p: .6, lacet: 20 }, attendu = { l: 1.2, h: .48, p: .55 };
const proche = (r, t) => { for (const [k, v] of Object.entries(t)) assert.ok(Math.abs(r[k] - vrai[k]) < v, `${k} ${r[k]} au lieu de ${vrai[k]}`); };
const depart = { x: X0 * .8, y: 0, z: Z0 * .85, l: 1, h: .4, p: .5 };

test('une boîte posée au sol est retrouvée, orientation comprise', () => {
  const r = ajusterVolume({ vue, g: grille(compresser(peindre([vrai]), W, H)), depart, attendu, fixes: ['y'], lacets: [-60, -30, 0, 30, 60] });
  assert.ok(r.recouvrement > .97, `recouvrement ${r.recouvrement}`); proche(r, { x: .12, z: .2, h: .05 });
});
test('la partie cachée ne raccourcit pas l’objet', () => {
  const plein = peindre([vrai]), cache = new Uint8Array(W * H), vu = plein.slice(), xs = []; plein.forEach((v, i) => v && xs.push(i % W)); const limite = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * .3;
  for (let i = 0; i < vu.length; i++) if (i % W < limite) { cache[i] = 1; vu[i] = 0; }
  const o = { vue, depart: { ...depart, ...attendu }, attendu, fixes: ['y'], lacets: [0, 30], distance: Math.hypot(X0, Z0) }, g = compresser(vu, W, H);
  const avec = ajusterVolume({ ...o, g: grille(g, cache) }), sans = ajusterVolume({ ...o, g: grille(g) });
  assert.ok(Math.abs(avec.l - 1.3) < Math.abs(sans.l - 1.3), `${avec.l} contre ${sans.l}`);
});
test('un élément coupé par le bord garde son côté visible, comme le détecteur l’a vu', () => {
  const plein = peindre([vrai]), xs = [], ys = []; plein.forEach((v, i) => { if (v) { xs.push(i % W); ys.push(Math.floor(i / W)); } });
  const limite = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * .4, vu = plein.slice();
  for (let i = 0; i < vu.length; i++) if (i % W < limite) vu[i] = 0;
  const o = { vue, depart: { ...depart, ...attendu }, attendu: { h: attendu.h, p: attendu.p }, fixes: ['y'], lacets: [0, 30], distance: Math.hypot(X0, Z0), g: grille(compresser(vu, W, H)) };
  const vise = { x0: 0, y0: Math.min(...ys) / H * 1000, x1: (Math.max(...xs) + 1) / W * 1000, y1: (Math.max(...ys) + 1) / H * 1000, coupe: ['gauche'] };
  const droite = b => Math.max(...silhouette(vue, b).map(p => p[0])), cible = Math.max(...xs) + 1;
  const avec = ajusterVolume({ ...o, vise, W, H }), sans = ajusterVolume(o);
  assert.ok(Math.abs(droite(avec) - cible) < Math.abs(droite(sans) - cible) || Math.abs(droite(avec) - cible) < 4, `bord ${droite(avec)} contre ${cible} (sans : ${droite(sans)})`);
});
