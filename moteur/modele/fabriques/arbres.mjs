// Arbres : { l, h, couleur, graine, neige } en mètres → pièces. Hauteur exacte h, diamètre au plus l.
import { cylindre, poser, sphere } from '../formes.mjs';
import { hasard, teinte } from './hasard.mjs';
const NEIGE = [226, 232, 242], ECORCE = [78, 60, 48];

// Une branche de conifère : une palme fine et tombante, faite de deux triangles pliés.
function palme(a, y, r, chute, large, dy = 0) { const c = Math.cos(a), s = Math.sin(a), p = (d, k, e) => [c * d - s * k, Math.max(0, y + dy - e), s * d + c * k], bout = p(r, 0, chute), m = r * .55; return [[p(0, 0, 0), p(m, large, chute * .5), bout], [p(0, 0, 0), bout, p(m, -large, chute * .5)]]; }
function feuillage({ l, h, graine, etages, branches }) {
  const R = hasard(graine), t = [], n = []; for (let i = 0; i < etages; i++) {
    const k = i / etages, y = h * (.1 + .86 * k), r = l / 2 * (1 - k) ** .85 * (.9 + .1 * Math.sin(i * 2.3)) + l * .012, nb = Math.max(6, Math.round(branches * (1 - k * .6)));
    for (let b = 0; b < nb; b++) { const a = 2 * Math.PI * (b + R() * .7) / nb + i, d = Math.min(l / 2, r * (.72 + .3 * R())), ch = d * (.2 + .24 * R()), w = d * .24 + l * .012; t.push(...palme(a, y, d, ch, w)); if (R() < .75) n.push(...palme(a, y, d * .86, ch * .86, w * .62, h * .006)); }
  }
  t.push(...poser(cylindre(l * .02, h * .06, 6, 0), { position: [0, h * .94, 0] })); return { t, n };
}
// Le cœur sombre empêche de voir le fond au travers.
const coeur = (l, h) => poser(cylindre(l * .2, h * .86, 11, 0), { position: [0, h * .1, 0] });
function ramure({ l, h, graine, niveaux = 3 }) {
  const R = hasard(graine), t = []; const branche = (o, a, b, long, r, n) => { t.push(...poser(cylindre(r, long, 5, r * .55), { inclinaison: a, lacet: b, position: o })); const ia = a * Math.PI / 180, ib = b * Math.PI / 180, d = [Math.sin(ia) * Math.sin(ib), Math.cos(ia), Math.sin(ia) * Math.cos(ib)], fin = f => o.map((v, k) => v + d[k] * long * f); if (n > 0) for (let i = 0; i < 4; i++) branche(fin(.45 + .55 * (i + R() * .5) / 4), Math.min(80, a + 18 + R() * 32), b + i * 97 + R() * 60, long * (.42 + .22 * R()), r * .5, n - 1); };
  branche([0, 0, 0], 0, 0, h * .62, Math.max(.02, h * .017), niveaux); let mh = 0, mr = 0; for (const p of t.flat()) { mh = Math.max(mh, p[1]); mr = Math.max(mr, Math.hypot(p[0], p[2])); } return poser(t, { echelle: [l / 2 / mr, h / mh, l / 2 / mr] });
}
const masse = ({ l, h, graine }, n, bas) => { const R = hasard(graine); return Array.from({ length: n }, (_, i) => { const a = i * 2.4, d = l * .24 * (i ? 1 : 0), r = l * (.19 + .06 * R()), v = (h - bas) * (.24 + .08 * R()); return poser(sphere(r, v, r, 9), { position: [Math.cos(a) * d, i ? bas + (h - bas - 2 * v) * R() * .8 : h - 2 * v, Math.sin(a) * d] }); }).flat(); };

// Un buisson sans feuilles : des rameaux fins partent du pied en éventail et se divisent. Rend les rameaux et, à part, la neige prise dans la touffe.
function touffe({ l, h, graine, tiges = 26 }) {
  const R = hasard(graine), t = [], r0 = Math.max(.007, h * .013), branche = (o, a, b, long, r, n) => { t.push(...poser(cylindre(r, long, 4, r * .5), { inclinaison: a, lacet: b, position: o })); const ia = a * Math.PI / 180, ib = b * Math.PI / 180, d = [Math.sin(ia) * Math.sin(ib), Math.cos(ia), Math.sin(ia) * Math.cos(ib)]; if (n > 0) for (let i = 0; i < 3; i++) { const f = .4 + .2 * i + .15 * R(); branche(o.map((v, k) => v + d[k] * long * f), Math.max(0, Math.min(78, a + (R() - .4) * 44)), b + (R() - .5) * 80, long * (.4 + .2 * R()), r * .6, n - 1); } };
  for (let i = 0; i < tiges; i++) { const q = Math.sqrt((i + .5) / tiges), b = i * 137.5, a = b * Math.PI / 180; branche([Math.sin(a) * h * .16 * q, 0, Math.cos(a) * h * .16 * q], 4 + 60 * q * (.8 + .3 * R()), b, h * (.62 + .3 * R()), r0, 2); }
  let mh = 0, mr = 0; for (const p of t.flat()) { mh = Math.max(mh, p[1]); mr = Math.max(mr, Math.hypot(p[0], p[2])); }
  const neige = Array.from({ length: 5 }, (_, i) => { const a = i * 2.4, d = l * .13 * (i ? 1 : 0), r = l * (.07 + .04 * R()); return poser(sphere(r, h * .07, r, 7), { position: [Math.cos(a) * d, 0, Math.sin(a) * d] }); }).flat(); return { rameaux: poser(t, { echelle: [l / 2 / mr, h / mh, l / 2 / mr] }), neige };
}
// Vert franc : le buisson a ses feuilles. Sinon ce sont des rameaux ; mêlée de neige sur la photo, leur teinte y paraît trop claire.
const feuillu = c => c[1] > c[0] + 6 && c[1] > c[2] + 6, bois = c => .3 * c[0] + .59 * c[1] + .11 * c[2] > 85 ? [82, 66, 58] : c;

// Une couronne pleine, pâle et froide n'est pas un feuillu (en hiver il est nu) : c'est un sapin sous la neige, mal reconnu.
const enneige = c => c[2] >= c[0] && .3 * c[0] + .59 * c[1] + .11 * c[2] > 100, SAPIN = [46, 68, 60];
export const ARBRES = {
  'conifère': ({ l, h, couleur: c, graine = 1, neige = false }) => { const f = feuillage({ l, h, graine, etages: 22, branches: 19 }); return [{ triangles: cylindre(h * .013, h * .4, 7), couleur: ECORCE, rugosite: .95 }, { triangles: coeur(l, h), couleur: teinte(c, .6), rugosite: 1 }, { triangles: f.t, couleur: c, rugosite: .95 }, ...(neige ? [{ triangles: f.n, couleur: NEIGE, rugosite: .9 }] : [])]; },
  'sapin décoré': ({ l, h, couleur: c, graine = 1, neige = false }) => {
    const H = h * .94, f = feuillage({ l, h: H, graine, etages: 26, branches: 24 }), R = hasard(graine + 7), sur = (n, r, k) => Array.from({ length: n }, (_, i) => { const u = (i + .5) / n, q = 1 - Math.sqrt(1 - u * .97), a = i * 2.39996, d = l / 2 * (1 - q) ** .85 * k * (.9 + .1 * R()); return poser(sphere(r, r, r, 5), { position: [Math.cos(a) * d, H * (.08 + .86 * q), Math.sin(a) * d] }); }).flat(), vert = [Math.min(c[0], 70), Math.max(c[1] * .8, 62), Math.min(c[2], 48)];
    const etoile = []; for (let i = 0; i < 5; i++) for (const z of [1, -1]) { const p = (a, r) => [Math.sin(a) * r, h - h * .035 + Math.cos(a) * h * .035 * r / (h * .035), 0], a = i * 2 * Math.PI / 5; etoile.push([[0, h * .965, z * h * .008], p(a, h * .035), p(a + Math.PI / 5, h * .015)], [[0, h * .965, z * h * .008], p(a - Math.PI / 5, h * .015), p(a, h * .035)]); }
    return [{ triangles: cylindre(h * .02, h * .2, 8), couleur: ECORCE, rugosite: .95 }, { triangles: coeur(l, H), couleur: teinte(vert, .55), rugosite: 1 }, { triangles: f.t, couleur: vert, rugosite: .95 }, ...(neige ? [{ triangles: f.n, couleur: NEIGE, rugosite: .9 }] : []), { triangles: sur(34, l * .02, .97), couleur: [214, 190, 160], rugosite: .25, metal: .3 }, { triangles: sur(18, l * .019, .95), couleur: [160, 34, 36], rugosite: .25 }, { triangles: sur(150, l * .0065, 1), couleur: [255, 214, 130], emission: 1 }, { triangles: etoile, couleur: [255, 214, 120], emission: .9 }];
  },
  'arbre nu': o => [{ triangles: ramure({ graine: 1, ...o }), couleur: o.couleur, rugosite: .95 }],
  bouleau: o => [{ triangles: ramure({ graine: 1, ...o }), couleur: [196, 190, 182], rugosite: .85 }],
  feuillu: o => enneige(o.couleur) ? ARBRES['conifère']({ ...o, couleur: SAPIN, neige: true }) : [{ triangles: cylindre(o.h * .025, o.h * .5, 8), couleur: ECORCE, rugosite: .95 }, { triangles: masse({ graine: 1, ...o }, 8, o.h * .3), couleur: o.couleur, rugosite: 1 }],
  buisson: o => !feuillu(o.couleur) ? (t => [{ triangles: t.rameaux, couleur: bois(o.couleur), rugosite: .95 }, ...(o.neige ? [{ triangles: t.neige, couleur: NEIGE, rugosite: .9 }] : [])])(touffe({ graine: 1, ...o })) : [{ triangles: masse({ graine: 1, ...o }, 7, 0), couleur: o.couleur, rugosite: 1 }, ...(o.neige ? [{ triangles: poser(masse({ graine: 1, ...o }, 4, o.h * .5), { echelle: [.8, 1, .8] }), couleur: NEIGE, rugosite: .9 }] : [])]
};
