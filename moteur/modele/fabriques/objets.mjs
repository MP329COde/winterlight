// Petits objets et décorations : { l, h, p, couleur, graine } en mètres → pièces posées en y = 0.
import { arrondi, boiteDe, coussin, cylindre, pave, poser, sphere } from '../formes.mjs';
import { hasard, teinte as T } from './hasard.mjs';
const P = (l, h, p, x = 0, y = 0, z = 0, a = {}) => poser(pave(l, h, p), { position: [x, y, z], ...a }), C = (r, h, y = 0, n = 14, rh = r, x = 0, z = 0) => poser(cylindre(r, h, n, rh), { position: [x, y, z] });
// Ramène une forme libre exactement dans sa boîte.
const caler = (t, l, h, p) => { const { min, max } = boiteDe(t), d = max.map((v, k) => v - min[k] || 1); return t.map(q => q.map(v => [((v[0] - min[0]) / d[0] - .5) * l, (v[1] - min[1]) / d[1] * h, ((v[2] - min[2]) / d[2] - .5) * p])); };
const caillou = ({ l, h, p = l, graine = 1 }) => { const R = hasard(graine), k = [R() * 6, R() * 6, R() * 6]; return caler(sphere(1, 1, 1, 12).map(t => t.map(([x, y, z]) => { const f = 1 + .13 * Math.sin(x * 3.1 + k[0]) + .11 * Math.sin(z * 3.7 + k[1]) + .08 * Math.sin(y * 4.3 + k[2]); return [x * f, y > .5 ? .5 + (y - .5) * f : y * .8 + .1, z * f]; })), l, h, p); };
// Tissu posé en travers d'un bord : le milieu en haut, les deux pans qui tombent, des plis.
function drape({ l, h, p = l, graine = 1 }) {
  const R = hasard(graine), a = R() * 6, n = 14, m = 10, pt = (i, j, e) => { const u = i / n * 2 - 1, v = j / m * 2 - 1, b = Math.abs(v), y = 1 - Math.max(0, (b - .45) / .55) ** 1.4, z = Math.sign(v) * Math.min(b * 1.5, 1 + .04 * Math.sin(u * 9 + a)); return [u + .03 * Math.sin(v * 7 + a), y + .035 * Math.sin(u * 11 + a + v * 2) * (.4 + b) + e, z + .05 * Math.sin(u * 13 + a) * b]; }, t = [];
  for (const e of [0, -.05]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = [pt(i, j, e), pt(i, j + 1, e), pt(i + 1, j + 1, e), pt(i + 1, j, e)]; t.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); } return caler(t, l, h, p);
}
const PAPIERS = [[196, 160, 118], [168, 34, 38], [206, 190, 168], [120, 40, 40]];
export const OBJETS = {
  cadeau: ({ l, h, p = l, couleur: c, graine = 1 }) => { const r = Math.min(l, p) * .11, e = .004, rub = c[0] > c[1] * 1.6 ? [230, 205, 160] : [176, 28, 34], H = h * .93; return [{ triangles: P(l - 2 * e, H - e, p - 2 * e), couleur: c ?? PAPIERS[graine % 4], rugosite: .6 }, { triangles: [...P(r, H, p), ...P(l, H, r), ...poser(coussin(r * 2.6, r * 1.6, r), { lacet: 30, position: [-r * .9, h - r * 1.6 < H ? H - r * .2 : H, 0], echelle: [1, Math.min(1, (h - H) / (r * 1.4)), 1] }), ...poser(coussin(r * 2.6, r * 1.6, r), { lacet: -30, position: [r * .9, H - r * .2, 0], echelle: [1, Math.min(1, (h - H) / (r * 1.4)), 1] })], couleur: rub, rugosite: .35 }]; },
  // Une botte pendue : la jambe, le pied tourné d’un côté et le revers clair. arrondi() pose sa base en y = 0.
  chaussette: ({ l, h, p, couleur: c }) => { const j = l * .58, x = (l - j) / 2, bloc = (L, H, P2, cx, cy) => poser(arrondi(L, H, P2, P2 * .45, 2), { position: [cx, cy, 0] }); return [{ triangles: [...bloc(j, h * .64, p * .8, x, h * .2), ...bloc(l, h * .34, p * .8, 0, 0)], couleur: c, rugosite: 1 }, { triangles: bloc(j, h * .18, p, x, h * .82), couleur: [228, 222, 212], rugosite: 1 }]; },
  // Une luge : deux patins relevés à l'avant (du côté des x positifs), quatre montants et une assise à lattes.
  luge: ({ l, h, p, couleur: c }) => {
    const e = Math.min(.035, p * .09), bois = [], patin = [];
    for (const z of [-p / 2 + e / 2, p / 2 - e / 2]) {
      patin.push(...P(l * .82, e, e, -l * .09, 0, z));
      // L'avant remonte en demi-ovale jusqu'à la hauteur de la luge, par petits tronçons centrés sur la courbe.
      const n = 8, q = i => { const t = i / n * Math.PI; return [l * .32 + l * .12 * Math.sin(t), e / 2 + (h - e) * (1 - Math.cos(t)) / 2]; };
      for (let i = 0; i < n; i++) { const [x0, y0] = q(i), [x1, y1] = q(i + 1); patin.push(...poser(poser(pave(Math.hypot(x1 - x0, y1 - y0) * 1.04, e, e), { position: [0, -e / 2, 0] }), { roulis: Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI, position: [(x0 + x1) / 2, (y0 + y1) / 2, z] })); }
      for (const x of [-l * .36, l * .14]) bois.push(...P(e * 1.3, h * .62, e, x, e, z));
    }
    for (let i = 0; i < 4; i++) bois.push(...P(l * .72, e * .7, p / 4 * .8, -l * .12, h * .62 + e, -p / 2 + p / 8 + i * p / 4));
    return [{ triangles: bois, couleur: c, rugosite: .6 }, { triangles: patin, couleur: c.map(v => v * .7), rugosite: .45 }];
  },
  // Un canoë : coque pointue aux deux bouts, relevée aux extrémités, ouverte sur le dessus, avec son plat-bord.
  bateau: ({ l, h, p, couleur: c }) => {
    const N = 16, M = 8, ext = [], int = [], bord = [], anneau = (t, k) => { const e = Math.abs(2 * t - 1), w = p / 2 * Math.sin(Math.PI * Math.min(.985, Math.max(.015, t))) ** .55 * k, haut = h * (.55 + .45 * e ** 3), bas = h * .3 * e ** 4 + (1 - k) * h * .35; return Array.from({ length: M + 1 }, (_, j) => { const a = (j / M - .5) * Math.PI; return [l * (t - .5), bas + (haut - bas) * (1 - Math.cos(a)), w * Math.sin(a)]; }); };
    const quad = (s, A, B, C, D) => s.push([A, B, C], [A, C, D]);
    for (let i = 0; i < N; i++) { const a = anneau(i / N, 1), b = anneau((i + 1) / N, 1), u = anneau(i / N, .86), v = anneau((i + 1) / N, .86); for (let j = 0; j < M; j++) { quad(ext, a[j], b[j], b[j + 1], a[j + 1]); quad(int, u[j], u[j + 1], v[j + 1], v[j]); } quad(bord, a[0], u[0], v[0], b[0]); quad(bord, a[M], b[M], v[M], u[M]); }
    for (const [t, sens] of [[0, 1], [1, -1]]) { const a = anneau(t, 1), u = anneau(t, .86); for (let j = 0; j < M; j++) sens > 0 ? quad(bord, a[j], a[j + 1], u[j + 1], u[j]) : quad(bord, a[j], u[j], u[j + 1], a[j + 1]); }
    return [{ triangles: ext, couleur: c, rugosite: .55 }, { triangles: int, couleur: c.map(v => v * .75), rugosite: .7 }, { triangles: bord, couleur: c.map(v => Math.min(255, v * 1.2)), rugosite: .5 }];
  },
  // Un passant debout : deux jambes, un manteau qui s'évase, les bras le long du corps et une tête. Sa couleur est celle de l'habit.
  personne: ({ l, h, p = l * .6, couleur: c }) => {
    const e = Math.min(p, h * .2), j = l * .24, habit = [...C(l * .34, h * .4, h * .42, 12, l * .25)];
    for (const x of [-1, 1]) habit.push(...poser(arrondi(l * .15, h * .34, e * .55, l * .06, 2), { position: [x * l * .42, h * .46, 0] }));
    habit.splice(0, habit.length, ...habit.map(t => t.map(([x, y, z]) => [x, y, Math.max(-e / 2, Math.min(e / 2, z))])));
    return [{ triangles: habit, couleur: c, rugosite: 1 }, { triangles: [-1, 1].flatMap(x => P(j, h * .44, Math.min(e * .6, j), x * l * .15)), couleur: c.map(v => v * .55), rugosite: .9 },
      { triangles: poser(sphere(Math.min(l * .21, h * .065), h * .075, Math.min(l * .21, h * .065), 12), { position: [0, h * .85, 0] }), couleur: [128, 92, 74], rugosite: .9 }];
  },
  coussin: ({ l, h, p, couleur: c }) => [{ triangles: poser(coussin(l, h, p, 10)), couleur: c, rugosite: 1 }],
  // Une porte vitrée que rien ne porte : son cadre et un montant par vantail, à jour, pour qu'on voie au travers.
  'porte vitrée': ({ l, h, p, couleur: c }) => { const e = Math.min(.07, l / 8, h / 8), n = Math.max(1, Math.round(l / 1.1)); return [{ triangles: [...P(l, e, p), ...P(l, e, p, 0, h - e), ...Array.from({ length: n + 1 }, (_, i) => P(e, h - 2 * e, p, -l / 2 + e / 2 + i * (l - e) / n, e)).flat()], couleur: c, rugosite: .5 }]; },
  plaid: o => [{ triangles: drape(o), couleur: o.couleur, rugosite: 1 }],
  livre: ({ l, h, p, couleur: c }) => [{ triangles: [...P(l, h * .14, p), ...P(l, h * .14, p, 0, h * .86), ...P(l * .03, h, p, -l * .485)], couleur: c, rugosite: .6 }, { triangles: P(l * .95, h * .72, p * .95, 0, h * .14), couleur: [236, 228, 210], rugosite: .9 }],
  vase: ({ l, h, couleur: c }) => { const r = l / 2; return [{ triangles: [...C(r * .55, h * .25, 0, 18, r), ...C(r, h * .3, h * .25, 18, r * .85), ...C(r * .85, h * .25, h * .55, 18, r * .4), ...C(r * .4, h * .2, h * .8, 18, r * .6)], couleur: c, rugosite: .35 }]; },
  tasse: ({ l, h, couleur: c }) => [{ triangles: [...C(l * .34, h, 0, 16, l * .4), ...P(l * .12, h * .55, l * .08, l * .44, h * .22)], couleur: c, rugosite: .3 }, { triangles: C(l * .35, .002, h, 16), couleur: [70, 44, 30], rugosite: .3 }],
  bol: ({ l, h, couleur: c }) => [{ triangles: C(l * .28, h, 0, 20, l / 2), couleur: c, rugosite: .35 }],
  assiette: ({ l, h, couleur: c }) => [{ triangles: C(l * .34, h, 0, 24, l / 2), couleur: c, rugosite: .55 }],
  plateau: ({ l, h, p = l, couleur: c }) => [{ triangles: [...P(l, h * .4, p), ...P(l, h, .012, 0, 0, p / 2 - .006), ...P(l, h, .012, 0, 0, -p / 2 + .006), ...P(.012, h, p, l / 2 - .006), ...P(.012, h, p, -l / 2 + .006)], couleur: c, rugosite: .6 }],
  bouteille: ({ l, h, couleur: c }) => [{ triangles: [...C(l / 2, h * .6, 0), ...C(l / 2, h * .14, h * .6, 14, l * .17), ...C(l * .17, h * .26, h * .74)], couleur: c, rugosite: .15 }],
  'plante en pot': ({ l, h, couleur: c, graine = 1 }) => { const R = hasard(graine), t = [], r = l * .26, y = h * .34; for (let i = 0; i < 90; i++) { const a = R() * 6.283, d = l / 2 * (.35 + .65 * R()), hh = y + (h - y) * (.25 + .75 * R()) * (1 - .45 * d / l), w = .05 * l, s = Math.sin(a), k = Math.cos(a); t.push([[k * r * .5, y, s * r * .5], [k * d * .6 - s * w, (y + hh) / 2 + h * .05, s * d * .6 + k * w], [k * d, hh, s * d]], [[k * r * .5, y, s * r * .5], [k * d, hh, s * d], [k * d * .6 + s * w, (y + hh) / 2 + h * .05, s * d * .6 - k * w]]); } return [{ triangles: C(r * .78, y, 0, 16, r), couleur: [120, 108, 98], rugosite: .8 }, { triangles: caler(t, l, h * .7, l).map(q => q.map(v => [v[0], v[1] + h * .3, v[2]])), couleur: c, rugosite: .9 }]; },
  couronne: ({ l, h, p, couleur: c, graine = 1 }) => { const R = hasard(graine), t = [], q = []; for (let i = 0; i < 150; i++) { const a = R() * 6.283, d = .39 + .08 * (R() - .5), b = a + (R() - .5) * 2.2, w = .02, o = [Math.cos(a) * d, .5 + Math.sin(a) * d, (R() - .5) * .5]; t.push([o, [o[0] + Math.cos(b) * .11 - w, o[1] + Math.sin(b) * .11 + w, o[2] + .4 * R()], [o[0] + Math.cos(b) * .11 + w, o[1] + Math.sin(b) * .11 - w, o[2] + .4 * R()]]); } for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; q.push(...poser(sphere(l * .011, l * .011, l * .011, 5), { position: [Math.cos(a) * l * .4, h / 2 + Math.sin(a) * h * .4, p * .4] })); } return [{ triangles: caler(t, l, h, p), couleur: c, rugosite: .95 }, { triangles: q, couleur: [255, 214, 130], emission: 1 }]; },
  // Arceau de métal : deux montants et une traverse, dans le sens de la profondeur du tas.
  'porte-bûches': ({ l, h, p, couleur: c }) => { const e = Math.min(l, p / 3, h / 3); return [{ triangles: [...P(l, h - e, e, 0, 0, -(p - e) / 2), ...P(l, h - e, e, 0, 0, (p - e) / 2), ...P(l, e, p, 0, h - e)], couleur: c.map(v => v * .5), rugosite: .45 }]; },
  rocher: o => [{ triangles: caillou(o), couleur: o.couleur, rugosite: .95 }], 'bloc de glace': o => [{ triangles: caillou(o), couleur: o.couleur, rugosite: .25 }],
  'bûches': ({ l, h, p = l, couleur: c }) => { const t = [], b = [], r = Math.max(.035, Math.min(h / 4, .075)), n = Math.min(16, Math.max(1, Math.floor(l / (2 * r)))), m = Math.min(8, Math.max(1, Math.round(h / (1.8 * r)))); for (let j = 0; j < m; j++) for (let i = 0; i < n - j % 2; i++) { const x = -l / 2 + r + (i + (j % 2) / 2) * 2 * r, y = r + j * 1.75 * r; if (y + r > h + r * .4) continue; t.push(...poser(cylindre(r * .97, p * .98, 8), { inclinaison: 90, position: [x, y, -p * .49] })); b.push(...poser(cylindre(r * .8, p, 6), { inclinaison: 90, position: [x, y, -p / 2] })); } const u = caler([...t, ...b], l, h, p); return [{ triangles: u.slice(0, t.length), couleur: T(c, .75), rugosite: .95 }, { triangles: u.slice(t.length), couleur: [196, 160, 116], rugosite: .85 }]; }
};
