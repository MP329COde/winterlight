// Sièges : { l, h, p, couleur } en mètres → pièces. Posés en y = 0, avant vers +z, contenus dans l × h × p.
import { arrondi, coussin, cylindre, pave, poser } from '../formes.mjs';
const P = (l, h, p, x, y, z, a = {}) => poser(pave(l, h, p), { position: [x, y, z], ...a }), T = (c, f) => c.map(v => Math.max(0, Math.min(255, v * f)));
const BOIS = [104, 66, 40];
// Pièce aux arêtes rondes, mêmes cotes que P (arrondi garde la boîte exacte) : accoudoirs cylindriques, dessus adoucis.
const R = (l, h, p, x, y, z, r) => poser(arrondi(l, h, p, Math.min(r, l / 2, h / 2, p / 2), 2), { position: [x, y, z] });
// Coussin couché : e = épaisseur, un peu bombé.
const assise = (l, e, p, x, y, z) => [...R(l, e * .75, p, x, y, z, e * .3), ...poser(coussin(l, p, e * .7), { inclinaison: 90, position: [x, y + e * .65, z - p / 2] })];

// Laine bouclée : chaque sommet est déplacé un peu, toujours de la même façon au même endroit, donc sans fente.
const boucler = (triangles, r) => { const d = (p, k) => { const v = Math.sin(p[0] * 127.1 + p[1] * 311.7 + p[2] * 74.7 + k * 57.3) * 43758.5453; return (v - Math.floor(v) - .5) * 2 * r; }; return triangles.map(t => t.map(p => { const q = p.map(v => Math.round(v * 1e5) / 1e5); return p.map((v, k) => v + d(q, k)); })); };

// Cotes d'un canapé à dossiers mobiles, dans l'unité reçue ; h est la hauteur de sa structure, ses coussins dépassent : accoudoirs, épaisseur du dossier bas, dessous, hauts du dossier et des accoudoirs, assise.
export const CARCASSE = ({ l, h, p }) => ({ bras: Math.min(h * .36, l * .11), dos: p * .16, bas: h * .08, haut: h, cote: h * .9, assise: h * .6 });

// Canapé d'angle : une aile le long du fond (l), l'autre qui revient vers l'avant (p) du côté s ; e : profondeur d'une assise.
const angle = s => ({ l, h, p, couleur: c }) => {
  const e = Math.min(1, l * .45, p * .55), dos = e * .24, bras = Math.min(.24, e * .24), A = (a, b, d, x, y, z, r = .035) => poser(arrondi(a, b, d, r, 2), { position: [x, y, z] }), t = [], q = [], x = v => s * v, pente = -Math.min(9, Math.asin(Math.min(1, dos * .5 / (h * .5))) * 180 / Math.PI);
  // Vu de derrière, un dossier capitonné n'est pas un aplat : il est fait de modules d'environ 85 cm que leurs joints séparent.
  const modules = d => Math.max(1, Math.round(d / .85)), nf = modules(l), ns = modules(p - dos), wf = l / nf, ws = (p - dos) / ns;
  for (let i = 0; i < nf; i++) t.push(...A(wf - .012, h * .8, dos, (i + .5) * wf - l / 2, .04, -p / 2 + dos / 2));
  for (let i = 0; i < ns; i++) t.push(...A(dos, h * .8, ws - .012, x(l / 2 - dos / 2), .04, -p / 2 + dos + (i + .5) * ws));
  t.push(...A(l, h * .3, e, 0, .04, -p / 2 + e / 2), ...A(e, h * .3, p - e, x(l / 2 - e / 2), .04, e / 2), ...A(bras, h * .62, e, x(-l / 2 + bras / 2), .04, -p / 2 + e / 2), ...A(e, h * .62, bras, x(l / 2 - e / 2), .04, p / 2 - bras / 2));
  // Assises et dossiers : l'aile du fond va jusqu'au coin, l'autre s'arrête contre elle.
  const a = l - bras - dos, n = Math.min(4, Math.max(2, Math.round(a / .85))), w = a / n; for (let i = 0; i < n; i++) { const u = x(-l / 2 + bras + (i + .5) * w); q.push(...A(w * .98, h * .2, e - dos, u, h * .3 + .04, -p / 2 + dos + (e - dos) / 2, .05), ...poser(coussin(w * .95, h * .5, dos), { inclinaison: pente, position: [u, h * .5, -p / 2 + dos * 1.3] })); }
  const b = p - e - bras, m = Math.min(3, Math.max(1, Math.round(b / .85))), k = b / m; for (let i = 0; i < m; i++) { const z = -p / 2 + e + (i + .5) * k; q.push(...A(e - dos, h * .2, k * .98, x(l / 2 - dos - (e - dos) / 2), h * .3 + .04, z, .05), ...poser(poser(coussin(k * .95, h * .5, dos), { inclinaison: pente, position: [0, 0, 0] }), { lacet: -s * 90, position: [x(l / 2 - dos * 1.3), h * .5, z] })); }
  const pieds = [[-l / 2 + .08, -p / 2 + .08], [-l / 2 + .08, -p / 2 + e - .08], [l / 2 - .08, -p / 2 + .08], [l / 2 - .08, p / 2 - .08], [l / 2 - e + .08, p / 2 - .08]].flatMap(([a, b]) => P(.05, .05, .05, x(a), 0, b));
  return [{ triangles: t, couleur: c, rugosite: .95 }, { triangles: q, couleur: T(c, 1.05), rugosite: .95 }, { triangles: pieds, couleur: [40, 30, 24], rugosite: .6 }];
};
export const SIEGES = {
  'canapé d’angle à droite': angle(1), 'canapé d’angle à gauche': angle(-1),
  'canapé': ({ l, h, p, couleur: c }) => {
    const bras = Math.min(.24, l * .11), n = l < 1.9 ? 2 : 3, li = l - 2 * bras, w = li / n, dos = p * .24, t = [], q = [];
    t.push(...R(l, h * .3, p, 0, .04, 0, .02), ...R(bras, h * .66 - .04, p, -l / 2 + bras / 2, .04, 0, .03), ...R(bras, h * .66 - .04, p, l / 2 - bras / 2, .04, 0, .03), ...R(l, h * .82 - .04, dos, 0, .04, -p / 2 + dos / 2, .03));
    for (let i = 0; i < n; i++) { const x = -li / 2 + (i + .5) * w; q.push(...assise(w * .98, h * .17, p - dos, x, h * .3 + .04, dos / 2), ...poser(coussin(w * .96, h * .48, dos * .95), { inclinaison: -9, position: [x, h * .5, -p / 2 + dos * 1.25] })); }
    return [{ triangles: t, couleur: c, rugosite: .95 }, { triangles: q, couleur: T(c, 1.06), rugosite: .95 }, { triangles: [-1, 1].flatMap(a => [-1, 1].flatMap(b => P(.05, .05, .05, a * (l / 2 - .08), 0, b * (p / 2 - .08)))), couleur: [40, 30, 24], rugosite: .6 }];
  },
  // Structure basse à accoudoirs droits, dont les dossiers sont de gros coussins mobiles : ils sont des objets à part (voir garnir).
  'canapé à dossiers': ({ l, h, p, couleur: c }) => {
    const { bras, dos, bas, haut, cote, assise: y } = CARCASSE({ l, h, p }), n = l < 1.5 ? 1 : 2, w = (l - 2 * bras) / n, A = (a, b, d, x, yy, z, r = .035) => poser(arrondi(a, b, d, r), { position: [x, yy, z] });
    const t = [...A(l - 2 * bras, y * .62 - bas, p - .02, 0, bas, 0), ...A(l, haut - bas, dos, 0, bas, -p / 2 + dos / 2), ...[-1, 1].flatMap(s => A(bras, cote - bas, p, s * (l - bras) / 2, bas, 0))], q = [];
    for (let i = 0; i < n; i++) q.push(...A(w * .985, y * .4, p - dos, (i + .5) * w - w * n / 2, y * .6, dos / 2, .05));
    return [{ triangles: t, couleur: c, rugosite: .95 }, { triangles: q, couleur: T(c, 1.05), rugosite: .95 }, { triangles: [-1, 1].flatMap(a => [-1, 1].flatMap(b => P(.06, bas + .01, .06, a * (l / 2 - .08), 0, b * (p / 2 - .08)))), couleur: [40, 30, 24], rugosite: .6 }];
  },
  // bois : teinte vue de la structure ; toison : une peau de mouton claire est jetée dessus.
  fauteuil: ({ l, h, p, couleur: c, bois = BOIS, toison = false }) => {
    const b = .045, t = [], q = []; for (const s of [-1, 1]) { const x = s * (l / 2 - b / 2); t.push(...R(b, h * .62, b, x, 0, p / 2 - b, b * .4), ...R(b, h * .55, b, x, 0, -p / 2 + b * 2, b * .4), ...R(b * 1.4, b * .7, p * .85, x * .985, h * .6, .03, b * .33), ...R(b, b, p * .8, x, h * .3, 0, b * .4)); }
    q.push(...assise(l - 2 * b, h * .2, p * .74, 0, h * .3, p * .06), ...poser(coussin(l - 2 * b, h * .6, p * .2), { inclinaison: -14, position: [0, h * .42, -p * .22] }));
    if (toison) q.push(...boucler([...poser(coussin(l - 2 * b, p * .72, h * .13, 18), { inclinaison: 90, position: [0, h * .5, -p * .3] }), ...poser(coussin(l - 1.6 * b, h * .62, p * .2, 18), { inclinaison: -14, position: [0, h * .44, -p * .19] })], .014));
    return [{ triangles: t, couleur: bois, rugosite: .5 }, { triangles: q, couleur: c, rugosite: 1 }];
  },
  // Un fauteuil entièrement habillé (club, bergère) : une seule assise entre de larges accoudoirs roulés, dossier arrondi, pieds tournés.
  'fauteuil rembourré': ({ l, h, p, couleur: c }) => {
    const bras = Math.min(.22, l * .16), li = l - 2 * bras, dos = p * .24, pied = Math.max(.05, Math.min(.12, h * .1)), A = (a, b, d, x, y, z, r) => poser(arrondi(a, b, d, r, 4), { position: [x, y, z] });
    const t = [...A(l - bras, h * .3 + .04 - pied, p - .02, 0, pied, 0, .04), ...[-1, 1].flatMap(s => A(bras, h * .66 - pied, p, s * (l - bras) / 2, pied, 0, bras * .48)), ...A(l - bras * .5, h * .82 - pied, dos, 0, pied, -p / 2 + dos / 2, dos * .45)];
    const q = [...assise(li * .98, h * .17, p - dos, 0, h * .3 + .04, dos / 2), ...poser(coussin(li * .96, h * .48, dos * .95), { inclinaison: -9, position: [0, h * .5, -p / 2 + dos * 1.25] })];
    const pieds = [-1, 1].flatMap(a => [-1, 1].flatMap(b => poser(cylindre(.024, pied + .01, 8, .036), { position: [a * (l / 2 - .08), 0, b * (p / 2 - .08)] })));
    return [{ triangles: t, couleur: c, rugosite: .95 }, { triangles: q, couleur: T(c, 1.06), rugosite: .95 }, { triangles: pieds, couleur: [40, 30, 24], rugosite: .6 }];
  },
  'fauteuil de jardin': ({ l, h, p, couleur: c }) => {
    const t = [], e = .025; for (let i = 0; i < 5; i++) { const w = l * .68 / 5, r = 1 - Math.abs(i - 2) * .06; t.push(...poser(pave(w * .9, h * .78 * r, e), { inclinaison: -22, position: [(i - 2) * w, h * .3, -p * .12] })); }
    for (let i = 0; i < 5; i++) t.push(...P(l * .7, e, p * .1, 0, h * (.38 - i * .012 * 3 / 4) - (4 - i) * 0 - h * .02 * (4 - i) * .5, p * (.36 - i * .115), {}));
    for (const s of [-1, 1]) t.push(...P(l * .16, e, p * .86, s * l * .42, h * .58, p * .06), ...P(e * 1.6, h * .58, l * .12, s * l * .4, 0, p * .38), ...P(e * 1.6, h * .58, l * .1, s * l * .4, 0, -p * .22), ...poser(pave(e * 1.4, h * .1, p * .95), { inclinaison: 14, position: [s * l * .34, h * .2, 0] }));
    return [{ triangles: t, couleur: c, rugosite: .75 }];
  },
  // Une chaise à dossier plein : large traverse haute et lame centrale, qu'on voit de loin (des barreaux fins se fondent dans le décor).
  chaise: ({ l, h, p, couleur: c }) => {
    const b = .048, t = [], s = h * .48, z = -p / 2 + b / 2; for (const a of [-1, 1]) { const x = a * (l / 2 - b / 2); t.push(...P(b, s, b, x, 0, p / 2 - b / 2), ...P(b, h, b, x, 0, z), ...P(b * .6, b * .6, p - b, x, s * .45, 0)); }
    t.push(...P(l - b, h * .15, b * .7, 0, h * .84, z), ...P(l - b, h * .05, b * .6, 0, h * .59, z), ...P(l * .42, h * .2, b * .5, 0, h * .64, z)); // L'assise est sous le bord de la table, à l'ombre : claire, elle prendrait la place du dossier.
    return [{ triangles: t, couleur: c, rugosite: .55 }, { triangles: P(l, .055, p, 0, s, 0), couleur: T(c, .6), rugosite: .85 }];
  }
};
